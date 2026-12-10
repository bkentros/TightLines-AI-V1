import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  buildPierCastCityCalendar,
  buildPierCastCitySpeciesCards,
  pierCastCityTopPick,
  splitPierCastCitySpeciesCards,
} from "../lib/pierCastCityReportPresentation";
import type { PierCastSpeciesId } from "../lib/pierCastContracts";
import { selectPierCastCoveredStructures } from "../lib/pierCastCoveredStructures";
import {
  evaluatePierCastOpportunityV5,
  pierCastTemperatureSuitabilityV5,
  projectPierCastCityReportLabelsV5,
} from "../lib/pierCastOpportunityV5";
import { buildPierCastCatalog } from "../supabase/functions/_shared/pierCastEngine/config/catalog";
import { PIER_CAST_V4_CITY_REGIONS } from "../supabase/functions/_shared/pierCastEngine/config/conditionsV4";
import {
  getAuditedPierTargets,
  PIER_CAST_TARGET_AUDIT,
} from "../supabase/functions/_shared/pierCastEngine/config/pierTargetAudit";
import { PIER_CAST_SPECIES_PROFILES } from "../supabase/functions/_shared/pierCastEngine/config/species";
import {
  adaptPierCastCityReportToAuditedTargets,
  buildPierCastConditionsV4Outlook,
  projectPierCastConditionsCityReportV4,
  projectPierCastConditionsMapV4,
} from "../supabase/functions/_shared/pierCastEngine/pipeline/conditionsV4";
import { validatePierCastV3OpportunityMode } from "../supabase/functions/_shared/pierCastEngine/scoring/modesV3";
import type { PierCastCityId } from "../supabase/functions/_shared/pierCastEngine/types";

const ledgerDir = new URL("../docs/onboarding/piercast/", import.meta.url);
const ledger = JSON.parse(readFileSync(
  new URL("final-lake-michigan-pier-target-audit-2026-12.json", ledgerDir),
  "utf8",
)) as {
  version: string;
  cities: {
    cityId: PierCastCityId;
    coveredStructures: string[];
    primary: PierCastSpeciesId[];
    secondary: PierCastSpeciesId[];
    notSupported: PierCastSpeciesId[];
  }[];
  sources: Record<string, string>;
};

function outlook(
  localDate: string,
  degreesF: number,
  audited = true,
  cityIds = ledger.cities.map(({ cityId }) => cityId),
) {
  const generatedAt = `${localDate}T18:00:00.000Z`;
  const temperatureTimeline = Array.from({ length: 121 }, (_, hour) => ({
    validAt: new Date(Date.parse(generatedAt) + hour * 3_600_000).toISOString(),
    temperatureC: (degreesF - 32) / 1.8,
  }));
  return buildPierCastConditionsV4Outlook({
    generatedAt,
    source: {
      status: "fresh_archived_complete_cycle",
      productId: "NOAA_NOS_LMHOFS_REGULARGRID",
      issuedAt: `${localDate}T12:00:00.000Z`,
      fetchedAt: generatedAt,
      cycleAgeHours: 6,
    },
    cities: cityIds.map((cityId) => ({ cityId, dates: [{ localDate }], temperatureTimeline })),
  }, audited);
}

function evaluate(cityId: string, speciesId: PierCastSpeciesId, localDate: string, thermalValue = 1) {
  const row = evaluatePierCastOpportunityV5({ cityId, speciesId, localDate, thermalValue, auditedTargets: true });
  assert.ok(row, `${cityId}/${speciesId}/${localDate}`);
  return row;
}

test("the last three audits classify every catalog species and keep the published structures", () => {
  assert.equal(ledger.version, PIER_CAST_TARGET_AUDIT);
  const catalog = buildPierCastCatalog("public", "v3");
  for (const { cityId, primary, secondary, notSupported, coveredStructures } of ledger.cities) {
    assert.deepEqual(
      [...primary, ...secondary, ...notSupported].sort(),
      PIER_CAST_SPECIES_PROFILES.map(({ speciesId }) => speciesId).sort(),
      cityId,
    );
    const city = catalog.cities.find((entry) => entry.cityId === cityId);
    assert.ok(city, cityId);
    assert.deepEqual(
      selectPierCastCoveredStructures(city.structures).map(({ structureId }) => structureId).sort(),
      [...coveredStructures].sort(),
      cityId,
    );
    const targets = getAuditedPierTargets(cityId)!;
    assert.deepEqual(targets.filter(({ tier }) => tier === "primary").map(({ speciesId }) => speciesId), primary, cityId);
    assert.deepEqual(targets.filter(({ tier }) => tier === "secondary").map(({ speciesId }) => speciesId), secondary, cityId);
    for (const { speciesId, modes, closedWindows } of targets) {
      assert.ok(modes?.length, `${cityId}/${speciesId}`);
      for (const mode of modes) {
        assert.deepEqual(validatePierCastV3OpportunityMode(mode), [], mode.modeCalibrationId);
        for (const evidenceId of mode.fisheryEvidenceIds) assert.ok(ledger.sources[evidenceId], evidenceId);
      }
      for (const window of closedWindows ?? []) {
        for (const evidenceId of window.evidenceIds) assert.ok(ledger.sources[evidenceId], evidenceId);
      }
    }
  }
  for (const source of Object.values(ledger.sources)) {
    if (!source.startsWith("https://")) assert.ok(existsSync(new URL(source, ledgerDir)), source);
  }
});

test("all 32 city reports agree on the top pick, the daily cards, and the calendar in every season", () => {
  const ids = PIER_CAST_V4_CITY_REGIONS.map(({ cityId }) => cityId);
  assert.equal(new Set(ids).size, 32);
  for (const [date, temperature] of [
    ["2027-01-15", 38], ["2027-04-18", 46], ["2027-07-18", 66], ["2027-10-18", 51],
  ] as const) {
    const snapshot = outlook(date, temperature, true, ids);
    for (const cityId of ids) {
      const targets = getAuditedPierTargets(cityId);
      assert.ok(targets?.length, cityId);
      const report = projectPierCastConditionsCityReportV4(snapshot, cityId, targets[0]!.speciesId);
      assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT);
      const cards = buildPierCastCitySpeciesCards(projectPierCastCityReportLabelsV5(report, true));
      const { topSpecies, otherSpecies } = splitPierCastCitySpeciesCards(cards);
      const range = `${cityId}/${date}`;
      assert.equal(topSpecies.length, Math.min(4, cards.filter(({ todayEligible }) => todayEligible).length), range);
      assert.ok(topSpecies.every(({ rated, band }) => rated && band && band !== "usually_off"), range);
      assert.deepEqual([...topSpecies, ...otherSpecies].map(({ speciesId }) => speciesId).sort(), targets.map(({ speciesId }) => speciesId).sort(), range);
      const top = pierCastCityTopPick(report.species, cityId, true)?.speciesId;
      const calendar = buildPierCastCityCalendar({ report, weather: [], now: Date.parse(report.generatedAt) });
      assert.equal(topSpecies[0]?.speciesId, top, range);
      assert.equal(calendar[0]?.best?.speciesId, top, range);
      assert.deepEqual(
        calendar.map((day) => day.best?.speciesId),
        report.dailyOutlook?.slice(0, calendar.length).map((day) => day.best?.speciesId),
        range,
      );
    }
  }
});

test("the final rosters also work on legacy saved data and selected city map tiles", () => {
  const date = "2027-05-24";
  const legacy = outlook(date, 46, false);
  const current = outlook(date, 46);
  const map = projectPierCastConditionsMapV4(current, "lake_trout");
  for (const { cityId, primary, secondary, notSupported } of ledger.cities) {
    const oldCity = legacy.cities.find((city) => city.cityId === cityId)!;
    const saved = projectPierCastConditionsCityReportV4(legacy, cityId, oldCity.species[0]!.speciesId);
    const report = adaptPierCastCityReportToAuditedTargets(saved, "lake_trout");
    assert.equal(saved.targetAuditVersion, undefined, cityId);
    assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT, cityId);
    assert.equal(report.selectedSpeciesId, "lake_trout", cityId);
    assert.deepEqual(report.temperatureTimeline, saved.temperatureTimeline, cityId);
    assert.deepEqual(report.species.map(({ speciesId }) => speciesId).sort(), [...primary, ...secondary].sort(), cityId);
    const trout = buildPierCastCitySpeciesCards(report).find(({ speciesId }) => speciesId === "lake_trout");
    assert.ok(trout?.fit, cityId);
    const mapTrout = map.cities.find((city) => city.cityId === cityId)?.selectedSpecies?.frames[0];
    assert.equal(mapTrout?.seasonalOutlook.band, trout.band, cityId);
    for (const speciesId of notSupported) {
      assert.equal(evaluatePierCastOpportunityV5({ cityId, speciesId, localDate: date, thermalValue: 1, auditedTargets: true }), null);
    }
  }
});

test("Chicago separates spring coho, fall Chinook, cold shore lake trout and the perch closure", () => {
  const city = "chicago_il";
  assert.equal(evaluate(city, "coho_salmon", "2027-04-15").band, "excellent");
  assert.equal(evaluate(city, "coho_salmon", "2027-09-30").band, "good");
  assert.equal(evaluate(city, "chinook_salmon", "2027-07-24").band, "poor");
  assert.equal(evaluate(city, "chinook_salmon", "2027-09-25").band, "good");
  assert.equal(evaluate(city, "lake_trout", "2027-01-20").band, "poor");
  assert.equal(evaluate(city, "lake_trout", "2027-07-20").band, "usually_off");
  for (const date of ["2027-05-01", "2027-05-22", "2027-06-15"]) {
    const perch = evaluate(city, "yellow_perch", date);
    assert.equal(perch.closed, true, date);
    assert.equal(perch.score, null, date);
  }
  assert.equal(evaluate(city, "yellow_perch", "2027-06-16").closed, false);
  assert.equal(evaluate(city, "yellow_perch", "2027-12-12").timing, "peak");
  const lateSummer = outlook("2027-08-08", 70);
  const report = projectPierCastConditionsCityReportV4(lateSummer, city, "chinook_salmon");
  const { topSpecies } = splitPierCastCitySpeciesCards(buildPierCastCitySpeciesCards(report));
  assert.ok(topSpecies.some(({ speciesId }) => speciesId === "largemouth_bass" || speciesId === "freshwater_drum"));
});

test("Chicago keeps lake trout Limited throughout winter, including the New Year and leap day", () => {
  const cityId = "chicago_il";
  const dayMs = 86_400_000;
  for (let day = Date.UTC(2027, 11, 1); day < Date.UTC(2028, 3, 1); day += dayMs) {
    const localDate = new Date(day).toISOString().slice(0, 10);
    for (const temperatureF of [33, 39, 45]) {
      const thermal = pierCastTemperatureSuitabilityV5("lake_trout", (temperatureF - 32) / 1.8);
      assert.notEqual(thermal, null);
      const row = evaluate(cityId, "lake_trout", localDate, thermal!);
      assert.equal(row.band, "poor", `${localDate} at ${temperatureF}°F`);
      assert.equal(row.closed, false);
    }
  }

  const winter = outlook("2028-02-15", 35);
  const report = projectPierCastConditionsCityReportV4(winter, cityId, "lake_trout");
  const { topSpecies, otherSpecies } = splitPierCastCitySpeciesCards(buildPierCastCitySpeciesCards(report));
  const lakeTrout = [...topSpecies, ...otherSpecies].find(({ speciesId }) => speciesId === "lake_trout");
  assert.equal(lakeTrout?.rated, true);
  assert.equal(lakeTrout?.todayEligible, true);
  assert.equal(lakeTrout?.seasonLine, "Peak window");
});

test("Frankfort and Charlevoix keep spring lake trout, distinguish menominee, and honor MM 1–5 dates", () => {
  const frankfort = "frankfort_elberta_mi";
  const charlevoix = "charlevoix_mi";
  for (const city of [frankfort, charlevoix]) {
    for (const date of ["2027-10-01", "2027-11-10", "2027-12-31"]) {
      const row = evaluate(city, "lake_trout", date);
      assert.equal(row.closed, true, `${city}/${date}`);
      assert.equal(row.score, null);
    }
    for (const date of ["2027-01-01", "2027-09-30"]) {
      assert.equal(evaluate(city, "lake_trout", date).closed, false, `${city}/${date}`);
    }
  }
  const cold = pierCastTemperatureSuitabilityV5("lake_trout", (45 - 32) / 1.8)!;
  assert.equal(evaluate(frankfort, "lake_trout", "2027-04-24", cold).band, "fair");
  assert.equal(evaluate(charlevoix, "lake_trout", "2027-05-23", cold).band, "fair");
  assert.equal(evaluate(frankfort, "lake_trout", "2027-02-15").band, "poor");
  assert.equal(evaluate(charlevoix, "lake_trout", "2027-07-28").band, "usually_off");
  assert.equal(evaluate(frankfort, "round_whitefish", "2027-10-28").band, "poor");
  assert.equal(evaluate(frankfort, "round_whitefish", "2027-10-28").timing, "peak");
  assert.equal(evaluate(frankfort, "coho_salmon", "2027-04-19").band, "poor");
  assert.equal(evaluate(frankfort, "coho_salmon", "2027-10-02").band, "excellent");
  for (const date of ["2027-06-10", "2027-07-18"]) {
    assert.equal(evaluate(frankfort, "chinook_salmon", date).band, "poor", date);
  }
  assert.equal(evaluate(frankfort, "chinook_salmon", "2027-09-13").band, "excellent");
  assert.equal(evaluatePierCastOpportunityV5({
    cityId: frankfort,
    speciesId: "chinook_salmon",
    localDate: "2027-06-10",
    thermalValue: 1,
    auditedTargets: false,
  })?.timing, "off");
  assert.equal(evaluate(charlevoix, "smallmouth_bass", "2027-08-14").timing, "peak");
  assert.equal(evaluate(charlevoix, "smallmouth_bass", "2027-10-21").timing, "past");
  assert.ok(evaluate(charlevoix, "walleye", "2027-05-25").score! > evaluate(charlevoix, "walleye", "2027-08-12").score!);
});

test("final batch scores stay bounded over a full annual cycle including leap day", () => {
  for (const { cityId, primary, secondary } of ledger.cities) {
    for (const speciesId of [...primary, ...secondary]) {
      let hasInSeasonOpportunity = false;
      for (let day = 0; day < 366; day += 1) {
        const date = new Date(Date.UTC(2028, 0, day + 1)).toISOString().slice(0, 10);
        const ideal = evaluate(cityId, speciesId, date);
        const poor = evaluate(cityId, speciesId, date, 0.2);
        const unavailable = evaluate(cityId, speciesId, date, null);
        assert.equal(ideal.timing, poor.timing, `${cityId}/${speciesId}/${date}`);
        assert.equal(ideal.timing, unavailable.timing, `${cityId}/${speciesId}/${date}`);
        assert.equal(unavailable.score, null);
        if (ideal.closed) {
          assert.equal(ideal.score, null);
          assert.equal(poor.score, null);
        } else {
          assert.ok(poor.score !== null && ideal.score !== null);
          assert.ok(poor.score >= 1 && ideal.score >= poor.score && ideal.score <= 10);
          hasInSeasonOpportunity ||= ideal.timing === "peak";
        }
      }
      assert.ok(hasInSeasonOpportunity, `${cityId}/${speciesId}`);
    }
  }
});
