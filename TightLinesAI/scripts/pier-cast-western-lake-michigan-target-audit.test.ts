import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildPierCastCityCalendar,
  buildPierCastCitySpeciesCards,
  pierCastCityTopPick,
} from "../lib/pierCastCityReportPresentation";
import type { PierCastSpeciesId } from "../lib/pierCastContracts";
import { selectPierCastCoveredStructures } from "../lib/pierCastCoveredStructures";
import { evaluatePierCastOpportunityV5, pierCastTemperatureSuitabilityV5 } from "../lib/pierCastOpportunityV5";
import { buildPierCastCatalog } from "../supabase/functions/_shared/pierCastEngine/config/catalog";
import {
  addAuditedPierStructures,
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
  "../docs/onboarding/piercast/western-lake-michigan-pier-target-audit-2026-12.json",
  import.meta.url,
), "utf8")) as {
  version: string;
  cities: { cityId: PierCastCityId; primary: string[]; secondary: string[] }[];
  sources: Record<string, string>;
};

// Dec. 9 nearshore model values rounded to a tenth of a degree Fahrenheit.
const decemberF: Partial<Record<PierCastCityId, number>> = {
  two_rivers_wi: 42.7,
  manitowoc_wi: 41.1,
  kewaunee_wi: 43.1,
  algoma_wi: 42.1,
  waukegan_il: 46.7,
};

function outlook(localDate: string, audited = true, constantF?: number) {
  const generatedAt = `${localDate}T19:00:00.000Z`;
  return buildPierCastConditionsV4Outlook({
    generatedAt,
    source: {
      status: "fresh_archived_complete_cycle",
      productId: "NOAA_NOS_LMHOFS_REGULARGRID",
      issuedAt: `${localDate}T12:00:00.000Z`,
      fetchedAt: generatedAt,
      cycleAgeHours: 7,
    },
    cities: ledger.cities.map(({ cityId }) => ({
      cityId,
      dates: [{ localDate }],
      temperatureTimeline: Array.from({ length: 121 }, (_, hour) => ({
        validAt: new Date(Date.parse(generatedAt) + hour * 3_600_000).toISOString(),
        temperatureC: ((constantF ?? decemberF[cityId]!) - 32) / 1.8,
      })),
    })),
  }, audited);
}

function evaluate(cityId: string, speciesId: PierCastSpeciesId, localDate: string, thermalValue = 1) {
  const result = evaluatePierCastOpportunityV5({ cityId, speciesId, localDate, thermalValue, auditedTargets: true });
  assert.ok(result, `${cityId}/${speciesId}/${localDate}`);
  return result;
}

test("five audited pier rosters surface in city reports while legacy reports retain their original roster", () => {
  assert.equal(ledger.version, PIER_CAST_TARGET_AUDIT);
  const current = outlook("2026-12-09");
  const legacy = outlook("2026-12-09", false);
  assert.deepEqual(current.cities.map(({ cityId }) => cityId), legacy.cities.map(({ cityId }) => cityId));
  for (const { cityId, primary, secondary } of ledger.cities) {
    const report = projectPierCastConditionsCityReportV4(current, cityId, "brown_trout");
    const cards = buildPierCastCitySpeciesCards(report);
    assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "primary").map(({ speciesId }) => speciesId).sort(), [...primary].sort(), cityId);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "secondary").map(({ speciesId }) => speciesId).sort(), [...secondary].sort(), cityId);
    assert.equal(cards.some(({ speciesId }) => speciesId === "burbot" || speciesId === "lake_whitefish"), false, cityId);
    assert.equal(cards.some(({ speciesId }) => speciesId === "lake_trout"), cityId === "kewaunee_wi", cityId);
  }

  const stored = projectPierCastConditionsCityReportV4(legacy, "algoma_wi", "brown_trout");
  assert.equal(stored.targetAuditVersion, undefined);
  assert.ok(stored.species.every(({ speciesId }) => speciesId !== "northern_pike"));
  const adapted = adaptPierCastCityReportToAuditedTargets(stored, "northern_pike");
  assert.equal(adapted.selectedSpeciesId, "northern_pike");
  assert.equal(adapted.targetAuditVersion, PIER_CAST_TARGET_AUDIT);
  assert.deepEqual(adapted.temperatureTimeline, stored.temperatureTimeline);
});

test("Algoma puts the construction closure on the north pier and keeps south access unverified", () => {
  const prior = buildPierCastCatalog("review", "v3").cities.find(({ cityId }) => cityId === "algoma_wi")!;
  assert.deepEqual(prior.structures.map(({ accessStatus }) => accessStatus), ["reported_closed", "route_unverified"]);
  const projected = addAuditedPierStructures(prior.cityId, prior.structures);
  const shown = selectPierCastCoveredStructures(projected);
  assert.deepEqual(shown.map(({ structureId, accessStatus }) => [structureId, accessStatus]), [
    ["algoma_south_breakwater", "route_unverified"],
    ["algoma_north_pier", "reported_closed"],
  ]);
  assert.equal(shown[1]?.accessRoute, null);
  assert.equal(shown[1]?.liveAccessStatus, "reported_closed");
  assert.equal(shown[0]?.liveAccessStatus, "not_live_checked");
  assert.deepEqual(addAuditedPierStructures(prior.cityId, projected), projected);
});

test("the December replay, spring trout and fall salmon use the original report presentation", () => {
  const december = outlook("2026-12-09");
  for (const { cityId } of ledger.cities) {
    const report = projectPierCastConditionsCityReportV4(december, cityId, "brown_trout");
    const top = pierCastCityTopPick(report.species, cityId, true);
    assert.equal(top?.speciesId, cityId === "waukegan_il" ? "brown_trout" : "steelhead", cityId);
    assert.equal(top?.band, cityId === "waukegan_il" ? "fair" : "poor", cityId);
    assert.equal(buildPierCastCityCalendar({ report, weather: [], now: Date.parse(report.generatedAt) }).length, 5);
    const brown = evaluate(cityId, "brown_trout", "2027-04-15");
    assert.equal(brown.timing, "peak", cityId);
    const decemberBrown = evaluate(cityId, "brown_trout", "2026-12-09");
    assert.notEqual(decemberBrown.timing, "peak", cityId);
    assert.ok(brown.score! > decemberBrown.score!, cityId);
    assert.equal(evaluate(cityId, "chinook_salmon", "2027-09-12").timing, "peak", cityId);
    assert.notEqual(evaluate(cityId, "chinook_salmon", "2027-08-05").timing, "peak", cityId);
  }
  assert.equal(evaluate("waukegan_il", "coho_salmon", "2027-04-20").band, "excellent");
  assert.equal(evaluate("manitowoc_wi", "steelhead", "2027-06-18").timing, "peak");
  assert.notEqual(evaluate("waukegan_il", "steelhead", "2027-07-22").timing, "peak");
});

test("the revised shore targets and Waukegan perch closure reach the map and leaderboard", () => {
  const spring = outlook("2027-05-15", true, 50);
  const lakeTrout = projectPierCastConditionsLeaderboardV4(spring, "lake_trout");
  assert.deepEqual(lakeTrout.cities.map(({ cityId }) => cityId), ["kewaunee_wi"]);
  assert.equal(lakeTrout.cities[0]?.seasonalOutlook.band, "poor");
  assert.equal(evaluate("kewaunee_wi", "lake_trout", "2027-05-15").timing, "peak");
  assert.equal(evaluate("kewaunee_wi", "lake_trout", "2027-10-25").timing, "approaching");
  assert.equal(evaluate("kewaunee_wi", "lake_trout", "2028-02-29").band, "poor");
  assert.equal(evaluate("kewaunee_wi", "lake_trout", "2027-07-20").timing, "off");

  const fall = outlook("2027-09-23", true, 59);
  const pike = projectPierCastConditionsMapV4(fall, "northern_pike");
  assert.deepEqual(pike.cities.filter(({ selectedSpecies }) => !!selectedSpecies).map(({ cityId }) => cityId), [
    "manitowoc_wi", "algoma_wi",
  ]);
  assert.equal(pike.cities.find(({ cityId }) => cityId === "algoma_wi")
    ?.selectedSpecies?.frames[0]?.seasonalOutlook.band, "poor");
  assert.equal(evaluate("algoma_wi", "northern_pike", "2027-09-23").timing, "peak");

  assert.equal(evaluate("waukegan_il", "yellow_perch", "2027-04-12").band, "fair");
  for (const [date, closed] of [
    ["2027-04-30", false], ["2027-05-01", true], ["2027-06-15", true], ["2027-06-16", false],
  ] as const) {
    assert.equal(evaluate("waukegan_il", "yellow_perch", date).closed, closed, date);
  }
  const closed = outlook("2027-05-27", true, 66);
  const report = projectPierCastConditionsCityReportV4(closed, "waukegan_il", "yellow_perch");
  assert.equal(report.species.find(({ speciesId }) => speciesId === "yellow_perch")?.rankingDisposition, "blocked");
  const map = projectPierCastConditionsMapV4(closed, "yellow_perch");
  assert.ok(map.cities.find(({ cityId }) => cityId === "waukegan_il")?.selectedSpecies?.frames
    .every((frame) => frame.rankingDisposition === "blocked"));
});

test("every audited target passes a leap-year and normal-year scoring replay", () => {
  const dates = Array.from({ length: 732 }, (_, day) =>
    new Date(Date.UTC(2027, 11, 31 + day)).toISOString().slice(0, 10));
  for (const { cityId } of ledger.cities) {
    for (const { speciesId } of getAuditedPierTargets(cityId)!) {
      const pair = getAuditedPierPair(cityId, speciesId)!;
      assert.ok(pierCastTemperatureSuitabilityV5(speciesId, 8) !== null, speciesId);
      assert.equal(new Set(pair.modes.map(({ modeId }) => modeId)).size, pair.modes.length);
      for (const mode of pair.modes) {
        assert.deepEqual(validatePierCastV3OpportunityMode(mode), []);
        for (const source of mode.fisheryEvidenceIds.filter((id) => id.startsWith("WLM_"))) {
          assert.ok(ledger.sources[source], source);
        }
      }
      let last: number | null = null;
      let hasPeak = false;
      for (const localDate of dates) {
        const key = `${cityId}/${speciesId}/${localDate}`;
        const [poor, fair, ideal] = [0, 0.5, 1].map((thermal) => evaluate(cityId, speciesId, localDate, thermal));
        assert.equal(poor.timing, ideal.timing, key);
        if (ideal.closed) {
          assert.deepEqual([poor.score, fair.score, ideal.score], [null, null, null], key);
        } else {
          const ceiling = Math.max(...evaluatePierCastV3ModePotentials({ localDate, modes: pair.modes })
            .map((mode) => mode.seasonalPotential));
          assert.ok(1 <= poor.score! && poor.score! <= fair.score! && fair.score! <= ideal.score!, key);
          assert.ok(ideal.score! <= ceiling + 1e-9 && ceiling <= 10, key);
          if (speciesId !== "chinook_salmon") {
            assert.ok(Math.abs(ideal.score! - ceiling) < 1e-9, key);
          }
        }
        if (localDate.endsWith("01-01") && last !== null) {
          assert.ok(Math.abs(ideal.phaseAvailability - last) < 0.1, key);
        }
        last = ideal.phaseAvailability;
        hasPeak ||= ideal.timing === "peak";
      }
      assert.ok(hasPeak, `${cityId}/${speciesId}`);
    }
  }
});
