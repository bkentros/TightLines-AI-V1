import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildPierCastCityCalendar,
  buildPierCastCitySpeciesCards,
  pierCastCityTopPick,
} from "../lib/pierCastCityReportPresentation";
import type { PierCastSpeciesId } from "../lib/pierCastContracts";
import {
  evaluatePierCastOpportunityV5,
  pierCastTemperatureSuitabilityV5,
} from "../lib/pierCastOpportunityV5";
import {
  getAuditedPierPair,
  getAuditedPierTargets,
  PIER_CAST_TARGET_AUDIT,
} from "../supabase/functions/_shared/pierCastEngine/config/pierTargetAudit";
import {
  adaptPierCastCityReportToAuditedTargets,
  buildPierCastConditionsV4Outlook,
  projectPierCastConditionsCityReportV4,
  projectPierCastConditionsLeaderboardV4,
  projectPierCastConditionsMapV4,
} from "../supabase/functions/_shared/pierCastEngine/pipeline/conditionsV4";
import {
  evaluatePierCastV3ModePotentials,
  validatePierCastV3OpportunityMode,
} from "../supabase/functions/_shared/pierCastEngine/scoring/modesV3";
import type { PierCastCityId } from "../supabase/functions/_shared/pierCastEngine/types";

const ledger = JSON.parse(readFileSync(new URL(
  "../docs/onboarding/piercast/southern-wisconsin-pier-target-audit-2026-12.json",
  import.meta.url,
), "utf8")) as {
  version: string;
  cities: { cityId: PierCastCityId; primary: string[]; secondary: string[] }[];
  sources: Record<string, string>;
};
// Rounded examples from the Dec. 9 NOAA cycle and one Lake Huron control.
const modeledDecemberF: Partial<Record<PierCastCityId, number>> = {
  sheboygan_wi: 42.3,
  port_washington_wi: 44.7,
  milwaukee_wi: 46.3,
  racine_wi: 44.5,
  kenosha_wi: 45.1,
  caseville_mi: 37.5,
};

function outlook(localDate: string, audited = true, constantF?: number) {
  const generatedAt = `${localDate}T17:00:00.000Z`;
  return buildPierCastConditionsV4Outlook({
    generatedAt,
    source: {
      status: "fresh_archived_complete_cycle",
      productId: "NOAA_NOS_LMHOFS_REGULARGRID",
      issuedAt: `${localDate}T12:00:00.000Z`,
      fetchedAt: generatedAt,
      cycleAgeHours: 5,
    },
    cities: [...ledger.cities.map(({ cityId }) => cityId), "caseville_mi" as const]
      .map((cityId) => ({
        cityId,
        dates: [{ localDate }],
        temperatureTimeline: Array.from({ length: 121 }, (_, hour) => ({
          validAt: new Date(Date.parse(generatedAt) + hour * 3_600_000).toISOString(),
          temperatureC: ((constantF ?? modeledDecemberF[cityId]!) - 32) / 1.8,
        })),
      })),
  }, audited);
}

function evaluate(cityId: string, speciesId: PierCastSpeciesId, localDate: string, thermalValue = 1) {
  const evaluation = evaluatePierCastOpportunityV5({
    cityId,
    speciesId,
    localDate,
    thermalValue,
    auditedTargets: true,
  });
  assert.ok(evaluation, `${cityId}/${speciesId}/${localDate}`);
  return evaluation;
}

test("southern Wisconsin uses the audited roster only on the future report contract", () => {
  assert.equal(ledger.version, PIER_CAST_TARGET_AUDIT);
  const audited = outlook("2026-12-09");
  const legacy = outlook("2026-12-09", false);
  assert.deepEqual(audited.cities.map(({ cityId }) => cityId), legacy.cities.map(({ cityId }) => cityId));
  assert.equal(legacy.targetAuditVersion, undefined);
  assert.equal(legacy.cities.find(({ cityId }) => cityId === "sheboygan_wi")
    ?.species.some(({ speciesId }) => speciesId === "burbot"), false);
  assert.equal(legacy.cities.find(({ cityId }) => cityId === "port_washington_wi")
    ?.species.some(({ speciesId }) => speciesId === "burbot"), false);
  for (const { cityId, primary, secondary } of ledger.cities) {
    const report = projectPierCastConditionsCityReportV4(audited, cityId, "brown_trout");
    assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT, cityId);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "primary").map(({ speciesId }) => speciesId).sort(), [...primary].sort(), cityId);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "secondary").map(({ speciesId }) => speciesId).sort(), [...secondary].sort(), cityId);
    assert.equal(report.species.some(({ speciesId }) => speciesId === "lake_trout"), cityId !== "kenosha_wi", cityId);
  }
  const saved = projectPierCastConditionsCityReportV4(legacy, "sheboygan_wi", "brown_trout");
  const adapted = adaptPierCastCityReportToAuditedTargets(saved, "lake_whitefish");
  assert.equal(adapted.selectedSpeciesId, "lake_whitefish");
  assert.equal(adapted.targetAuditVersion, PIER_CAST_TARGET_AUDIT);
  assert.deepEqual(adapted.temperatureTimeline, saved.temperatureTimeline);
  assert.equal(saved.selectedSpeciesId, "brown_trout");
  assert.equal(saved.targetAuditVersion, undefined);
});

test("lake trout stay Limited through winter at the supported Wisconsin and reviewed west Michigan piers", () => {
  const cities = [
    "sheboygan_wi", "port_washington_wi", "milwaukee_wi", "racine_wi", "kewaunee_wi",
    "st_joseph_mi", "south_haven_mi", "holland_mi", "grand_haven_mi", "manistee_mi",
  ] as const;
  for (const startYear of [2026, 2027]) {
    const winterEnd = Date.UTC(startYear + 1, 2, 1);
    for (let day = Date.UTC(startYear, 11, 1); day < winterEnd; day += 86_400_000) {
      const localDate = new Date(day).toISOString().slice(0, 10);
      for (const cityId of cities) {
        const result = evaluate(cityId, "lake_trout", localDate);
        assert.equal(result.band, "poor", `${cityId}/${localDate}`);
        assert.notEqual(result.timing, "peak", `${cityId}/${localDate}`);
        assert.notEqual(result.timing, "off", `${cityId}/${localDate}`);
        assert.equal(result.closed, false, `${cityId}/${localDate}`);
        const freezingFit = pierCastTemperatureSuitabilityV5("lake_trout", 0);
        assert.equal(evaluate(cityId, "lake_trout", localDate, freezingFit!).band, "poor", cityId);
      }
    }
  }
  const january = outlook("2027-01-15", true, 43);
  const map = projectPierCastConditionsMapV4(january, "lake_trout");
  const standings = projectPierCastConditionsLeaderboardV4(january, "lake_trout");
  for (const cityId of cities.slice(0, 4)) {
    const report = projectPierCastConditionsCityReportV4(january, cityId, "lake_trout");
    const cards = buildPierCastCitySpeciesCards(report);
    assert.equal(cards.find(({ speciesId }) => speciesId === "lake_trout")?.band, "poor", cityId);
    const selected = map.cities.find((city) => city.cityId === cityId)?.selectedSpecies?.frames[0];
    const standing = standings.cities.find((city) => city.cityId === cityId);
    assert.equal(standing?.rankingDisposition, "ranked", cityId);
    assert.deepEqual(selected?.seasonalOutlook, standing?.seasonalOutlook, cityId);
    assert.equal(evaluate(cityId, "lake_trout", "2027-07-15").timing, "off", cityId);
  }
  assert.equal(map.cities.find(({ cityId }) => cityId === "kenosha_wi")?.selectedSpecies, null);
});

test("December brown trout opportunity reflects port-level evidence and preserves spring peaks", () => {
  const december = outlook("2026-12-09");
  const decemberCards: Partial<Record<PierCastCityId, readonly [string, string]>> = {
    sheboygan_wi: ["In season", "poor"],
    port_washington_wi: ["Peak window", "good"],
    milwaukee_wi: ["In season", "fair"],
    racine_wi: ["In season", "fair"],
    kenosha_wi: ["Tapering off", "fair"],
  };
  const springPeakDates: Partial<Record<PierCastCityId, string>> = {
    sheboygan_wi: "2027-04-15",
    port_washington_wi: "2027-04-01",
    milwaukee_wi: "2027-04-01",
    racine_wi: "2027-04-01",
    kenosha_wi: "2027-04-01",
  };
  for (const { cityId } of ledger.cities) {
    const report = projectPierCastConditionsCityReportV4(december, cityId, "brown_trout");
    const card = buildPierCastCitySpeciesCards(report).find((row) => row.speciesId === "brown_trout");
    assert.deepEqual([card?.seasonLine, card?.band], decemberCards[cityId], cityId);
    assert.equal(card?.waterLine, cityId === "sheboygan_wi" ? "Good fit" : "Excellent fit", cityId);
    assert.equal(pierCastCityTopPick(report.species, cityId, true)?.speciesId, "brown_trout");
    const calendar = buildPierCastCityCalendar({ report, weather: [], now: Date.parse(report.generatedAt) });
    assert.equal(calendar.length, 5);
    assert.ok(calendar.every((day) => day.best?.speciesId === "brown_trout"), cityId);
    assert.ok(springPeakDates[cityId], cityId);
    const springPeak = evaluate(cityId, "brown_trout", springPeakDates[cityId]);
    const decemberOpportunity = evaluate(cityId, "brown_trout", "2026-12-09");
    assert.equal(springPeak.modeId, "spring_nearshore");
    assert.equal(springPeak.timing, "peak");
    assert.ok(springPeak.score! > decemberOpportunity.score!, cityId);
    if (cityId === "port_washington_wi") {
      const january = evaluate(cityId, "brown_trout", "2027-01-08");
      assert.equal(january.timing, "peak");
      assert.ok(springPeak.score! - january.score! < 0.25, cityId);
    } else {
      assert.ok(springPeak.score! - decemberOpportunity.score! > 2, cityId);
    }
    assert.equal(evaluate(cityId, "brown_trout", "2027-08-06").timing, "off");
    assert.equal(evaluate(cityId, "chinook_salmon", "2027-09-15").timing, "peak");
    assert.equal(evaluate(cityId, "coho_salmon", "2027-10-15").timing, "peak");
  }
  assert.ok(evaluate("sheboygan_wi", "brown_trout", "2027-10-05").score! >
    evaluate("sheboygan_wi", "brown_trout", "2027-12-09").score!);
  assert.ok(evaluate("kenosha_wi", "brown_trout", "2027-11-10").score! >
    evaluate("kenosha_wi", "brown_trout", "2027-12-09").score!);
});

test("the new pier targets reach city, leaderboard and map with the same seasonal and legal state", () => {
  const winter = outlook("2026-12-09");
  const burbot = projectPierCastConditionsLeaderboardV4(winter, "burbot");
  const burbotCities = burbot.cities.map(({ cityId }) => cityId).sort();
  assert.deepEqual(burbotCities, ["caseville_mi", "port_washington_wi", "sheboygan_wi"]);
  assert.equal(burbot.cities.find(({ cityId }) => cityId === "port_washington_wi")
    ?.seasonalOutlook.band, "poor");
  assert.ok(projectPierCastConditionsMapV4(winter, "burbot").cities
    .filter(({ cityId }) => burbotCities.includes(cityId))
    .every(({ selectedSpecies }) => selectedSpecies?.frames.every((frame) =>
      frame.thermalMatch.band === "excellent"
    )));

  const may = outlook("2027-05-29", true, 48);
  assert.equal(projectPierCastConditionsLeaderboardV4(may, "lake_whitefish").cities
    .find(({ cityId }) => cityId === "sheboygan_wi")?.seasonalOutlook.band, "poor");
  assert.equal(evaluate("sheboygan_wi", "lake_whitefish", "2027-05-29").timing, "peak");
  assert.equal(evaluate("sheboygan_wi", "lake_whitefish", "2027-12-09").timing, "off");
  for (const cityId of ["racine_wi", "kenosha_wi"] as const) {
    const report = projectPierCastConditionsCityReportV4(may, cityId, "yellow_perch");
    assert.equal(report.species.find(({ speciesId }) => speciesId === "yellow_perch")?.rankingDisposition, "blocked");
    const mapCity = projectPierCastConditionsMapV4(may, "yellow_perch").cities.find((city) => city.cityId === cityId);
    assert.ok(mapCity?.selectedSpecies?.frames.length);
    assert.ok(mapCity.selectedSpecies.frames.every((frame) => frame.rankingDisposition === "blocked"));
    assert.equal(evaluate(cityId, "yellow_perch", "2027-04-30").closed, false);
    assert.equal(evaluate(cityId, "yellow_perch", "2027-05-01").closed, true);
    assert.equal(evaluate(cityId, "yellow_perch", "2027-06-15").closed, true);
    assert.equal(evaluate(cityId, "yellow_perch", "2027-06-16").closed, false);
    assert.equal(evaluate(cityId, "yellow_perch", "2027-07-23").band, "fair");
  }
});

test("every audited Wisconsin target has a complete seasonal curve with bounded thermal scoring", () => {
  const dates = Array.from({ length: 367 + 365 }, (_, day) =>
    new Date(Date.UTC(2027, 11, 31 + day)).toISOString().slice(0, 10)
  );
  for (const { cityId } of ledger.cities) {
    for (const { speciesId } of getAuditedPierTargets(cityId)!) {
      const pair = getAuditedPierPair(cityId, speciesId);
      assert.ok(pair, `${cityId}/${speciesId}`);
      assert.ok(pierCastTemperatureSuitabilityV5(speciesId, 8) !== null);
      assert.equal(new Set(pair.modes.map(({ modeId }) => modeId)).size, pair.modes.length);
      for (const mode of pair.modes) {
        assert.deepEqual(validatePierCastV3OpportunityMode(mode), []);
        if (mode.modeCalibrationId.endsWith("__wi_south_piers_v1")) {
          for (const id of mode.fisheryEvidenceIds) assert.ok(ledger.sources[id], id);
        }
      }
      let hasPeak = false;
      let lastAvailability: number | null = null;
      for (const localDate of dates) {
        const key = `${cityId}/${speciesId}/${localDate}`;
        const [poor, moderate, ideal] = [0, 0.5, 1].map((fit) => evaluate(cityId, speciesId, localDate, fit));
        assert.equal(poor.timing, ideal.timing, key);
        if (ideal.closed) {
          assert.deepEqual([poor.score, moderate.score, ideal.score], [null, null, null], key);
        } else {
          const ceiling = Math.max(...evaluatePierCastV3ModePotentials({ localDate, modes: pair.modes })
            .map((mode) => mode.seasonalPotential));
          assert.ok(1 <= poor.score! && poor.score! <= moderate.score! && moderate.score! <= ideal.score!, key);
          assert.ok(ideal.score! <= ceiling + 1e-9 && ceiling <= 10, key);
          if (speciesId !== "chinook_salmon") {
            assert.ok(Math.abs(ideal.score! - ceiling) < 1e-9, key);
          }
        }
        if (localDate.endsWith("01-01") && lastAvailability !== null) {
          assert.ok(Math.abs(ideal.phaseAvailability - lastAvailability) < 0.1, key);
        }
        lastAvailability = ideal.phaseAvailability;
        hasPeak ||= ideal.timing === "peak";
      }
      assert.ok(hasPeak, `${cityId}/${speciesId}`);
    }
  }
});
