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
import { projectPierCastLakeTroutStandingsV5 } from "../lib/pierCastLakeTroutV5";
import {
  evaluatePierCastOpportunityV5,
  getPierCastOpportunityPairV5,
  pierCastTemperatureSuitabilityV5,
  projectPierCastCityReportLabelsV5,
  projectPierCastLeaderboardV5,
} from "../lib/pierCastOpportunityV5";
import { buildPierCastCatalog } from "../supabase/functions/_shared/pierCastEngine/config/catalog";
import {
  addAuditedPierStructures,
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
  "../docs/onboarding/piercast/southeastern-lake-michigan-pier-target-audit-2026-12.json",
  import.meta.url,
), "utf8")) as {
  version: string;
  cities: { cityId: PierCastCityId; primary: PierCastSpeciesId[]; secondary: PierCastSpeciesId[] }[];
  sources: Record<string, string>;
};

function outlook(localDate: string, temperatureF: number, audited = true) {
  const generatedAt = `${localDate}T18:00:00.000Z`;
  const temperatureTimeline = Array.from({ length: 121 }, (_, hour) => ({
    validAt: new Date(Date.parse(generatedAt) + hour * 3_600_000).toISOString(),
    temperatureC: (temperatureF - 32) / 1.8,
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
    cities: ledger.cities.map(({ cityId }) => ({
      cityId,
      dates: [{ localDate }],
      temperatureTimeline,
    })),
  }, audited);
}

function evaluate(cityId: string, speciesId: PierCastSpeciesId, localDate: string, thermalValue = 1) {
  const result = evaluatePierCastOpportunityV5({ cityId, speciesId, localDate, thermalValue, auditedTargets: true });
  assert.ok(result, `${cityId}/${speciesId}/${localDate}`);
  return result;
}

test("five original city reports use the audited rosters, including saved reports", () => {
  assert.equal(ledger.version, PIER_CAST_TARGET_AUDIT);
  const current = outlook("2026-12-09", 43);
  const prior = outlook("2026-12-09", 43, false);
  for (const { cityId, primary, secondary } of ledger.cities) {
    const report = projectPierCastConditionsCityReportV4(current, cityId, "chinook_salmon");
    const legacy = projectPierCastConditionsCityReportV4(prior, cityId, "chinook_salmon");
    const updated = projectPierCastCityReportLabelsV5(report, true);
    assert.equal(legacy.targetAuditVersion, undefined, cityId);
    assert.equal(updated.targetAuditVersion, PIER_CAST_TARGET_AUDIT, cityId);
    const cards = buildPierCastCitySpeciesCards(updated);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "primary").map(({ speciesId }) => speciesId).sort(), [...primary].sort(), cityId);
    assert.deepEqual(getAuditedPierTargets(cityId)?.filter((target) => target.tier === "secondary").map(({ speciesId }) => speciesId).sort(), [...secondary].sort(), cityId);
    assert.equal(cards.find(({ speciesId }) => speciesId === "lake_whitefish")?.waterLine, "Excellent fit", cityId);
    assert.ok(cards.every(({ speciesId, rated }) => rated && speciesId !== "burbot"), cityId);
    const adapted = adaptPierCastCityReportToAuditedTargets(legacy, "lake_whitefish");
    assert.equal(adapted.selectedSpeciesId, "lake_whitefish", cityId);
    assert.deepEqual(adapted.temperatureTimeline, legacy.temperatureTimeline, cityId);
    assert.deepEqual(adapted.species.map(({ speciesId }) => speciesId).sort(), [...primary, ...secondary].sort(), cityId);
    const calendar = buildPierCastCityCalendar({ report: updated, weather: [], now: Date.parse(updated.generatedAt) });
    assert.equal(calendar.length, 5, cityId);
    const firstPick = pierCastCityTopPick(updated.species, cityId, true);
    assert.equal(calendar[0]?.best?.speciesId, firstPick?.speciesId, cityId);
    assert.ok(calendar.every((day) => day.best && [...primary, ...secondary].includes(day.best.speciesId)), cityId);
  }
  const michiganCity = projectPierCastConditionsCityReportV4(current, "michigan_city_in", "lake_whitefish");
  assert.equal(buildPierCastCitySpeciesCards(michiganCity).find(({ speciesId }) =>
    speciesId === "lake_whitefish")?.band, "good");
});

test("new lake trout and whitefish appear in the map and selected conditions, including legacy fallback", () => {
  const current = outlook("2026-11-24", 45);
  const prior = outlook("2026-11-24", 45, false);
  const legacyMap = projectPierCastConditionsMapV4(prior, null);
  const legacyStandings = projectPierCastConditionsLeaderboardV4(prior, "lake_trout");
  assert.equal(legacyStandings.cities.some(({ cityId }) => cityId === "michigan_city_in"), false);
  const restored = projectPierCastLeaderboardV5(projectPierCastLakeTroutStandingsV5({
    leaderboard: legacyStandings,
    auditedTargets: true,
    map: legacyMap,
  }), true);
  const michiganCity = restored.cities.find(({ cityId }) => cityId === "michigan_city_in");
  assert.equal(michiganCity?.rankingDisposition, "ranked");
  assert.ok(!michiganCity!.reasonCodes.includes("lake_trout_research_hold"));

  for (const speciesId of ["lake_trout", "lake_whitefish"] as const) {
    const map = projectPierCastConditionsMapV4(current, speciesId);
    const leaderboard = projectPierCastConditionsLeaderboardV4(current, speciesId);
    assert.equal(leaderboard.cities.length, 5, speciesId);
    for (const city of map.cities) {
      const frame = city.selectedSpecies?.frames[0];
      const standing = leaderboard.cities.find(({ cityId }) => cityId === city.cityId);
      assert.equal(frame?.rankingDisposition, "ranked", city.cityId);
      assert.equal(frame?.thermalMatch.band, "excellent", city.cityId);
      assert.deepEqual(frame?.seasonalOutlook, standing?.seasonalOutlook, city.cityId);
    }
  }
});

test("Grand Haven shows the North Pier closure while retaining an open route to South Pier", () => {
  const grandHaven = buildPierCastCatalog("public", "v3").cities.find(({ cityId }) => cityId === "grand_haven_mi")!;
  const structures = addAuditedPierStructures(grandHaven.cityId, grandHaven.structures);
  const [south, north] = selectPierCastCoveredStructures(structures);
  assert.equal(south?.structureId, "grand_haven_south_pier");
  assert.equal(south?.accessStatus, "open_by_published_rules");
  assert.match(south?.limitation ?? "", /November 1–30.*single-pointed unweighted hook/);
  assert.equal(north?.structureId, "grand_haven_north_pier");
  assert.equal(north?.accessStatus, "reported_closed");
  assert.equal(north?.accessRoute, null);
  assert.deepEqual(addAuditedPierStructures(grandHaven.cityId, structures), structures);
  assert.equal(evaluate(grandHaven.cityId, "lake_whitefish", "2027-11-09").closed, false);
});

test("port-specific runs, Limited species, and outside-season cold-water fit are distinct", () => {
  const checks = [
    ["michigan_city_in", "coho_salmon", "2027-03-24", "excellent", "peak"],
    ["michigan_city_in", "steelhead", "2027-07-07", "excellent", "peak"],
    ["michigan_city_in", "chinook_salmon", "2027-07-24", "poor", "approaching"],
    ["michigan_city_in", "chinook_salmon", "2027-09-08", "good", "peak"],
    ["michigan_city_in", "lake_whitefish", "2027-11-27", "good", "peak"],
    ["michigan_city_in", "lake_trout", "2027-11-24", "fair", "peak"],
    ["st_joseph_mi", "freshwater_drum", "2027-06-14", "good", "peak"],
    ["st_joseph_mi", "channel_catfish", "2027-06-21", "fair", "peak"],
    ["st_joseph_mi", "chinook_salmon", "2027-09-16", "fair", "peak"],
    ["south_haven_mi", "steelhead", "2027-06-24", "excellent", "peak"],
    ["south_haven_mi", "steelhead", "2027-10-19", "good", "peak"],
    ["south_haven_mi", "lake_trout", "2027-10-25", "fair", "peak"],
    ["holland_mi", "round_whitefish", "2027-10-24", "poor", "peak"],
    ["holland_mi", "yellow_perch", "2027-07-23", "good", "peak"],
    ["grand_haven_mi", "steelhead", "2027-10-24", "good", "peak"],
    ["grand_haven_mi", "coho_salmon", "2027-09-17", "excellent", "peak"],
    ["grand_haven_mi", "lake_whitefish", "2027-11-14", "good", "peak"],
  ] as const;
  for (const [city, species, date, band, timing] of checks) {
    const result = evaluate(city, species, date);
    assert.equal(result.band, band, `${city}/${species}/${date}`);
    assert.equal(result.timing, timing, `${city}/${species}/${date}`);
  }
  for (const { cityId } of ledger.cities) {
    for (const speciesId of ["lake_whitefish", "lake_trout"] as const) {
      assert.equal(evaluate(cityId, speciesId, "2027-07-15").band, "usually_off", `${cityId}/${speciesId}`);
      assert.equal(pierCastTemperatureSuitabilityV5(speciesId, 7), 1);
    }
    assert.equal(evaluate(cityId, "brown_trout", "2027-07-20").timing, "off", cityId);
    assert.ok(evaluate(cityId, "chinook_salmon", "2027-08-15").score! <= 4, cityId);
  }
});

test("southwest pier lake trout and lake whitefish have distinct fall, winter and spring opportunities", () => {
  for (const [cityId, peak] of [["st_joseph_mi", "2027-11-22"], ["south_haven_mi", "2027-10-25"]] as const) {
    const coldOpenWater = pierCastTemperatureSuitabilityV5("lake_trout", 2)!;
    const fall = evaluate(cityId, "lake_trout", peak);
    const winter = evaluate(cityId, "lake_trout", "2028-01-15", coldOpenWater);
    const spring = evaluate(cityId, "lake_trout", cityId === "st_joseph_mi" ? "2028-03-28" : "2028-04-30");
    assert.equal(fall.band, cityId === "st_joseph_mi" ? "good" : "fair");
    assert.equal(winter.band, "poor");
    assert.equal(winter.timing, "past");
    assert.equal(winter.closed, false);
    assert.equal(spring.timing, "peak");
    assert.equal(spring.band, "fair");
    assert.ok(fall.score! > spring.score! && spring.score! > winter.score!);

    const whitefishPeak = cityId === "st_joseph_mi" ? "2027-11-29" : "2027-11-21";
    const cold = outlook(whitefishPeak, 44);
    const report = projectPierCastConditionsCityReportV4(cold, cityId, "lake_whitefish");
    const labels = projectPierCastCityReportLabelsV5(report, true);
    const cards = buildPierCastCitySpeciesCards(labels);
    assert.equal(cards.find(({ speciesId }) => speciesId === "lake_whitefish")?.band, "good");
    assert.ok(cards.some(({ speciesId }) => speciesId === "lake_trout"));
    const calendar = buildPierCastCityCalendar({ report: labels, weather: [], now: Date.parse(labels.generatedAt) });
    assert.equal(calendar[0]?.best?.speciesId, "lake_whitefish", cityId);
    const map = projectPierCastConditionsMapV4(cold, "lake_whitefish");
    const standings = projectPierCastConditionsLeaderboardV4(cold, "lake_whitefish");
    const selected = map.cities.find((city) => city.cityId === cityId)?.selectedSpecies?.frames[0];
    assert.equal(selected?.thermalMatch.band, "excellent");
    assert.equal(selected?.seasonalOutlook.band, "good");
    assert.deepEqual(selected?.seasonalOutlook, standings.cities.find((row) => row.cityId === cityId)?.seasonalOutlook);
  }
});

test("all southeast pier targets replay in a leap and normal year at three thermal fits", () => {
  const dates = Array.from({ length: 731 }, (_, day) => new Date(Date.UTC(2027, 0, day + 1)).toISOString().slice(0, 10));
  for (const { cityId } of ledger.cities) {
    for (const { speciesId } of getAuditedPierTargets(cityId)!) {
      const pair = getPierCastOpportunityPairV5({ cityId, speciesId, auditedTargets: true });
      assert.ok(pair, `${cityId}/${speciesId}`);
      assert.ok(pierCastTemperatureSuitabilityV5(speciesId, 8) !== null, speciesId);
      assert.equal(new Set(pair.modes.map(({ modeId }) => modeId)).size, pair.modes.length);
      for (const configured of pair.modes) {
        assert.deepEqual(validatePierCastV3OpportunityMode(configured), []);
        for (const id of configured.fisheryEvidenceIds.filter((id) => id.startsWith("SLM_"))) {
          assert.ok(ledger.sources[id], id);
        }
      }
      let priorAvailability: number | null = null;
      let peakDays = 0;
      for (const localDate of dates) {
        const key = `${cityId}/${speciesId}/${localDate}`;
        const low = evaluate(cityId, speciesId, localDate, 0);
        const middle = evaluate(cityId, speciesId, localDate, 0.5);
        const ideal = evaluate(cityId, speciesId, localDate);
        const rawCeiling = Math.max(...evaluatePierCastV3ModePotentials({ localDate, modes: pair.modes }).map((mode) => mode.seasonalPotential));
        assert.equal(ideal.closed, false, key);
        assert.equal(low.timing, ideal.timing, key);
        assert.ok(1 <= low.score! && low.score! <= middle.score! && middle.score! <= ideal.score!, key);
        assert.ok(ideal.score! <= rawCeiling + 1e-9 && rawCeiling <= 10, key);
        if (speciesId !== "chinook_salmon") assert.ok(Math.abs(ideal.score! - rawCeiling) < 1e-9, key);
        if (localDate.endsWith("01-01") && priorAvailability !== null) {
          assert.ok(Math.abs(ideal.phaseAvailability - priorAvailability) <= 0.10, key);
        }
        priorAvailability = ideal.phaseAvailability;
        if (ideal.timing === "peak") peakDays += 1;
      }
      assert.ok(peakDays > 0, `${cityId}/${speciesId}`);
    }
  }
});
