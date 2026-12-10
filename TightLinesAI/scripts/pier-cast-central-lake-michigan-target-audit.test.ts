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
  "../docs/onboarding/piercast/central-lake-michigan-pier-target-audit-2026-12.json",
  import.meta.url,
), "utf8")) as {
  version: string;
  cities: { cityId: PierCastCityId; primary: PierCastSpeciesId[]; secondary: PierCastSpeciesId[] }[];
  sources: Record<string, string>;
};

function outlook(localDate: string, temperatureF: number, audited = true, includeCaseville = false) {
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
    cities: [
      ...ledger.cities.map(({ cityId }) => cityId),
      ...(includeCaseville ? ["caseville_mi" as const] : []),
    ]
      .map((cityId) => ({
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
    assert.ok(cards.every(({ rated }) => rated), cityId);
    const adapted = adaptPierCastCityReportToAuditedTargets(legacy, "brown_trout");
    assert.equal(adapted.selectedSpeciesId, "brown_trout", cityId);
    assert.deepEqual(adapted.temperatureTimeline, legacy.temperatureTimeline, cityId);
    assert.deepEqual(adapted.species.map(({ speciesId }) => speciesId).sort(), [...primary, ...secondary].sort(), cityId);
    const calendar = buildPierCastCityCalendar({ report: updated, weather: [], now: Date.parse(updated.generatedAt) });
    assert.equal(calendar.length, 5, cityId);
    const firstPick = pierCastCityTopPick(updated.species, cityId, true);
    assert.equal(calendar[0]?.best?.speciesId, firstPick?.speciesId, cityId);
    assert.ok(calendar.every((day) => day.best && [...primary, ...secondary].includes(day.best.speciesId)), cityId);
  }
});

test("coverage changes match between the city reports, map and standings", () => {
  const current = outlook("2026-04-25", 45, true, true);
  const prior = outlook("2026-04-25", 45, false, true);
  const coverage = {
    lake_trout: ["caseville_mi", "ludington_mi", "manistee_mi", "muskegon_mi", "whitehall_mi"],
    lake_whitefish: ["manistee_mi", "muskegon_mi", "whitehall_mi"],
    round_whitefish: ["ludington_mi", "manistee_mi", "muskegon_mi"],
    burbot: ["caseville_mi"],
  } as const;
  for (const [speciesId, cities] of Object.entries(coverage) as [keyof typeof coverage, readonly string[]][]) {
    const map = projectPierCastConditionsMapV4(current, speciesId);
    const standings = projectPierCastConditionsLeaderboardV4(current, speciesId);
    assert.deepEqual(standings.cities.map(({ cityId }) => cityId).sort(), [...cities], speciesId);
    assert.deepEqual(
      map.cities.filter(({ selectedSpecies }) => selectedSpecies?.frames[0]?.rankingDisposition === "ranked")
        .map(({ cityId }) => cityId).sort(),
      [...cities],
      speciesId,
    );
    for (const cityId of cities) {
      const city = map.cities.find((row) => row.cityId === cityId);
      const frame = city?.selectedSpecies?.frames[0];
      assert.equal(frame?.thermalMatch.band, "excellent", `${cityId}/${speciesId}`);
      assert.deepEqual(frame?.seasonalOutlook, standings.cities.find((row) => row.cityId === cityId)?.seasonalOutlook);
    }
  }

  const legacyMap = projectPierCastConditionsMapV4(prior, null);
  const legacyStandings = projectPierCastConditionsLeaderboardV4(prior, "lake_trout");
  const adapted = projectPierCastLeaderboardV5(projectPierCastLakeTroutStandingsV5({
    leaderboard: legacyStandings,
    auditedTargets: true,
    map: legacyMap,
  }), true);
  for (const cityId of coverage.lake_trout) {
    assert.equal(adapted.cities.find((row) => row.cityId === cityId)?.rankingDisposition, "ranked", cityId);
  }
  assert.equal(adapted.cities.find((row) => row.cityId === "pentwater_mi")?.rankingDisposition, undefined);
  assert.deepEqual(
    projectPierCastConditionsLeaderboardV4(prior, "burbot").cities.map(({ cityId }) => cityId).sort(),
    ["ludington_mi", "manistee_mi"],
  );
});

test("published pier access and gear rules are presented on the existing structure cards", () => {
  const catalog = buildPierCastCatalog("public", "v3");
  const structures = (cityId: PierCastCityId) => addAuditedPierStructures(
    cityId, catalog.cities.find((city) => city.cityId === cityId)!.structures,
  );
  const muskegon = structures("muskegon_mi");
  const covered = selectPierCastCoveredStructures(muskegon);
  assert.equal(covered.find(({ structureId }) => structureId === "muskegon_south_channel_pier")?.accessStatus, "not_live_verified");
  assert.equal(covered.find(({ structureId }) => structureId === "muskegon_outer_south_breakwater")?.accessStatus, "reported_closed");
  assert.equal(covered.find(({ structureId }) => structureId === "muskegon_north_channel_platforms")?.accessRoute, null);
  assert.deepEqual(addAuditedPierStructures("muskegon_mi", muskegon), muskegon);
  const [medbery] = structures("whitehall_mi");
  assert.match(medbery?.limitation ?? "", /November 1–30.*single-pointed unweighted hook/);
  assert.equal(medbery?.accessStatus, "open_by_published_rules");
  const manistee = selectPierCastCoveredStructures(structures("manistee_mi"));
  assert.ok(manistee.find(({ structureId }) => structureId === "manistee_stub_pier")?.accessRoute?.streetAddress.includes("110 S. Lakeshore"));
  assert.ok(manistee.some(({ structureId }) => structureId === "manistee_north_pier"));
});

test("season timing uses local run windows while low-odds fish remain limited", () => {
  const checks = [
    ["muskegon_mi", "walleye", "2027-04-28", "good", "peak"],
    ["muskegon_mi", "walleye", "2027-10-11", "fair", "peak"],
    ["muskegon_mi", "round_whitefish", "2027-04-17", "poor", "peak"],
    ["whitehall_mi", "brown_trout", "2027-04-25", "good", "peak"],
    ["muskegon_mi", "lake_whitefish", "2027-11-14", "good", "peak"],
    ["whitehall_mi", "lake_whitefish", "2027-11-16", "fair", "peak"],
    ["pentwater_mi", "steelhead", "2027-04-16", "good", "peak"],
    ["pentwater_mi", "steelhead", "2027-07-17", "fair", "peak"],
    ["pentwater_mi", "steelhead", "2027-10-22", "good", "peak"],
    ["ludington_mi", "coho_salmon", "2027-04-16", "poor", "peak"],
    ["ludington_mi", "coho_salmon", "2027-09-29", "fair", "peak"],
    ["ludington_mi", "round_whitefish", "2027-10-25", "poor", "peak"],
    ["ludington_mi", "lake_trout", "2027-10-27", "fair", "peak"],
    ["manistee_mi", "lake_trout", "2027-04-14", "fair", "peak"],
    ["manistee_mi", "lake_trout", "2027-10-30", "fair", "peak"],
    ["manistee_mi", "lake_whitefish", "2027-04-25", "poor", "peak"],
    ["manistee_mi", "round_whitefish", "2027-11-02", "poor", "peak"],
    ["manistee_mi", "steelhead", "2027-10-27", "excellent", "peak"],
  ] as const;
  for (const [cityId, speciesId, localDate, band, timing] of checks) {
    const actual = evaluate(cityId, speciesId, localDate);
    assert.deepEqual([actual.band, actual.timing], [band, timing], `${cityId}/${speciesId}/${localDate}`);
  }
  for (const { cityId } of ledger.cities) {
    assert.equal(evaluate(cityId, "brown_trout", "2027-07-20").timing, "off", cityId);
    assert.ok(evaluate(cityId, "chinook_salmon", "2027-07-25").score! <= 4, cityId);
    assert.ok(evaluate(cityId, "chinook_salmon", "2027-08-15").score! <= 4, cityId);
    for (const { speciesId } of getAuditedPierTargets(cityId)!) {
      if (speciesId === "lake_trout" || speciesId === "lake_whitefish" || speciesId === "round_whitefish") {
        assert.equal(evaluate(cityId, speciesId, "2027-07-20").timing, "off", `${cityId}/${speciesId}`);
        assert.equal(pierCastTemperatureSuitabilityV5(speciesId, 7), 1);
      }
    }
  }
});

test("all central Lake Michigan pier targets replay in a leap and normal year at three thermal fits", () => {
  const dates = Array.from({ length: 731 }, (_, day) => new Date(Date.UTC(2027, 0, day + 1)).toISOString().slice(0, 10));
  for (const { cityId } of ledger.cities) {
    for (const { speciesId } of getAuditedPierTargets(cityId)!) {
      const pair = getPierCastOpportunityPairV5({ cityId, speciesId, auditedTargets: true });
      assert.ok(pair, `${cityId}/${speciesId}`);
      assert.ok(pierCastTemperatureSuitabilityV5(speciesId, 8) !== null, speciesId);
      assert.equal(new Set(pair.modes.map(({ modeId }) => modeId)).size, pair.modes.length);
      for (const configured of pair.modes) {
        assert.deepEqual(validatePierCastV3OpportunityMode(configured), []);
        for (const id of configured.fisheryEvidenceIds.filter((id) => id.startsWith("CLM_"))) {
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
