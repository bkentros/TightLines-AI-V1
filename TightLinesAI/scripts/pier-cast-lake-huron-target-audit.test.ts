import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildPierCastCityCalendar,
  buildPierCastCitySpeciesCards,
  pierCastCityTopPick,
  splitPierCastCitySpeciesCards,
} from "../lib/pierCastCityReportPresentation";
import type {
  PierCastConditionsCatalogCityV4,
  PierCastSpeciesConditionsReadV4,
} from "../lib/pierCastConditionsV4";
import type { PierCastSpeciesId } from "../lib/pierCastContracts";
import { pickPierCastTopSalmonid } from "../lib/pierCastLanding";
import {
  evaluatePierCastOpportunityV5,
  getPierCastOpportunityPairV5,
  pierCastTemperatureSuitabilityV5,
  projectPierCastCityReportLabelsV5,
  projectPierCastLeaderboardV5,
  projectPierCastTargetSpeciesSummariesV5,
} from "../lib/pierCastOpportunityV5";
import {
  addAuditedPierStructures,
  getAuditedPierTargets,
  PIER_CAST_TARGET_AUDIT,
} from "../supabase/functions/_shared/pierCastEngine/config/lakeHuronPierTargets";
import { PIER_CAST_V4_CITY_REGIONS } from "../supabase/functions/_shared/pierCastEngine/config/conditionsV4";
import type { PierCastCityId } from "../supabase/functions/_shared/pierCastEngine/types";
import {
  adaptPierCastCityReportToAuditedTargets,
  buildPierCastConditionsV4Outlook,
  projectPierCastConditionsCityReportV4,
  projectPierCastConditionsLeaderboardV4,
  projectPierCastConditionsMapV4,
} from "../supabase/functions/_shared/pierCastEngine/pipeline/conditionsV4";
import { evaluatePierCastV3ModePotentials } from "../supabase/functions/_shared/pierCastEngine/scoring/modesV3";

const audit = JSON.parse(readFileSync(
  new URL(
    "../docs/onboarding/piercast/lake-huron-pier-target-audit-2026-12.json",
    import.meta.url,
  ),
  "utf8",
)) as {
  version: string;
  cities: { cityId: PierCastCityId; primary: string[]; secondary: string[] }[];
  sources: Record<string, string>;
};

function outlook(
  localDate: string,
  temperatureC: number,
  audited = true,
  hours = 121,
) {
  const generatedAt = `${localDate}T18:00:00.000Z`;
  const temperatureTimeline = Array.from({ length: hours }, (_, hour) => ({
    validAt: new Date(Date.parse(generatedAt) + hour * 3_600_000).toISOString(),
    temperatureC,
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
      ...audit.cities.map(({ cityId }) => cityId),
      "ludington_mi" as const,
    ]
      .map((cityId) => ({
        cityId,
        temperatureTimeline,
        dates: [{ localDate }],
      })),
  }, audited);
}

function timing(row: PierCastSpeciesConditionsReadV4) {
  return row.seasonalOutlook.reasonCodes.find((code) =>
    code.startsWith("pier_cast_v5_timing:")
  );
}

function evaluate(
  cityId: string,
  speciesId: PierCastSpeciesId,
  localDate: string,
  thermalValue: number | null,
) {
  return evaluatePierCastOpportunityV5({
    cityId,
    speciesId,
    localDate,
    thermalValue,
    auditedTargets: true,
  });
}

test("every Lake Huron roster agrees with the evidence ledger", () => {
  const current = outlook("2027-12-12", 3);
  const legacy = outlook("2027-12-12", 3, false);
  assert.equal(audit.version, PIER_CAST_TARGET_AUDIT);
  assert.deepEqual(
    audit.cities.map(({ cityId }) => cityId).sort(),
    PIER_CAST_V4_CITY_REGIONS.filter(({ lakeId }) => lakeId === "huron")
      .map(({ cityId }) => cityId).sort(),
  );
  for (const { cityId, primary, secondary } of audit.cities) {
    const targets = getAuditedPierTargets(cityId)!;
    const report = projectPierCastConditionsCityReportV4(
      current,
      cityId,
      targets[0]!.speciesId,
    );
    const cards = buildPierCastCitySpeciesCards(report);
    const groups = splitPierCastCitySpeciesCards(cards, cityId);
    assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT, cityId);
    assert.equal(
      new Set(cards.map((row) => row.speciesId)).size,
      targets.length,
      cityId,
    );
    assert.deepEqual(
      groups.mainTargets.map((row) => row.name.toLowerCase()).sort(),
      primary.map((name) => name.toLowerCase()).sort(),
      cityId,
    );
    assert.deepEqual(
      groups.otherSpecies.map((row) => row.name.toLowerCase()).sort(),
      secondary.map((name) => name.toLowerCase()).sort(),
      cityId,
    );
    for (const { modes } of targets) {
      for (const mode of modes ?? []) {
        for (const evidenceId of mode.fisheryEvidenceIds) {
          assert.ok(audit.sources[evidenceId], evidenceId);
        }
      }
    }
  }
  assert.deepEqual(
    current.cities.find((city) => city.cityId === "ludington_mi"),
    legacy.cities.find((city) => city.cityId === "ludington_mi"),
  );
  assert.doesNotThrow(() =>
    projectPierCastConditionsCityReportV4(legacy, "lexington_mi", "lake_trout")
  );
  assert.throws(
    () =>
      projectPierCastConditionsCityReportV4(
        current,
        "lexington_mi",
        "lake_trout",
      ),
    RangeError,
  );
});

test("every Lake Huron target survives report selection, older forecast adaptation, and the map", () => {
  const current = outlook("2027-05-20", 12, true, 6);
  const legacy = outlook("2027-05-20", 12, false, 6);
  const selections = new Map<
    PierCastSpeciesId,
    ReturnType<typeof projectPierCastConditionsMapV4>
  >();
  for (const { cityId } of audit.cities) {
    const targets = getAuditedPierTargets(cityId)!;
    const oldCity = legacy.cities.find((city) => city.cityId === cityId)!;
    const oldReport = projectPierCastConditionsCityReportV4(
      legacy,
      cityId,
      oldCity.species[0]!.speciesId,
    );
    const adapted = adaptPierCastCityReportToAuditedTargets(oldReport);
    assert.equal(oldReport.targetAuditVersion, undefined, cityId);
    assert.equal(adapted.targetAuditVersion, PIER_CAST_TARGET_AUDIT, cityId);
    assert.deepEqual(
      adapted.temperatureTimeline,
      oldReport.temperatureTimeline,
      cityId,
    );
    assert.deepEqual(
      adapted.species.map(({ speciesId }) => speciesId).sort(),
      targets.map(({ speciesId }) => speciesId).sort(),
      cityId,
    );
    for (const { speciesId, riverName } of targets) {
      const key = `${cityId}/${speciesId}`;
      const report = projectPierCastConditionsCityReportV4(
        current,
        cityId,
        speciesId,
      );
      assert.equal(report.selectedSpeciesId, speciesId, key);
      assert.ok(
        buildPierCastCitySpeciesCards(report).some((card) =>
          card.speciesId === speciesId
        ),
        key,
      );
      let map = selections.get(speciesId);
      if (!map) {
        map = projectPierCastConditionsMapV4(current, speciesId);
        selections.set(speciesId, map);
      }
      const selection = map.cities.find((city) => city.cityId === cityId)
        ?.selectedSpecies;
      assert.equal(selection?.speciesId, speciesId, key);
      assert.equal(
        selection?.frames[0]?.thermalMatch.temperatureC,
        riverName ? null : 12,
        key,
      );
    }
  }
});

test("the rechecked pier catches have bounded seasons and tentative ratings stay Limited", () => {
  const windows = [
    ["lexington_mi", "brown_trout", "2027-10-16", "poor"],
    ["lexington_mi", "steelhead", "2027-04-25", "excellent"],
    ["lexington_mi", "yellow_perch", "2027-10-21", "excellent"],
    ["port_sanilac_mi", "brown_trout", "2027-04-24", "poor"],
    ["port_sanilac_mi", "chinook_salmon", "2027-10-01", "poor"],
    ["port_sanilac_mi", "lake_trout", "2027-10-23", "poor"],
    ["port_sanilac_mi", "white_bass", "2027-06-24", "poor"],
    ["port_sanilac_mi", "atlantic_salmon", "2027-05-21", "fair"],
    ["tawas_city_mi", "freshwater_drum", "2027-06-26", "fair"],
    ["tawas_city_mi", "largemouth_bass", "2027-07-08", "poor"],
    ["oscoda_mi", "brown_trout", "2027-04-14", "fair"],
    ["oscoda_mi", "northern_pike", "2027-09-22", "poor"],
    ["harrisville_mi", "atlantic_salmon", "2027-04-23", "fair"],
    ["alpena_mi", "coho_salmon", "2027-10-21", null],
  ] as const;
  for (const [cityId, speciesId, peak, band] of windows) {
    const result = evaluate(cityId, speciesId, peak, 1);
    assert.equal(result?.timing, "peak", `${cityId}/${speciesId}`);
    assert.equal(result?.band, band, `${cityId}/${speciesId}`);
  }
  assert.equal(
    evaluate("port_sanilac_mi", "lake_trout", "2027-07-15", 1)?.timing,
    "off",
  );
  assert.equal(evaluate("lexington_mi", "lake_trout", "2027-04-22", 1), null);
  assert.equal(
    evaluate("lexington_mi", "steelhead", "2027-08-15", 1)?.timing,
    "off",
  );
  assert.equal(
    evaluate("lexington_mi", "atlantic_salmon", "2027-08-01", 1)?.timing,
    "off",
  );
  assert.equal(evaluate("tawas_city_mi", "burbot", "2027-11-22", 1), null);
});

test("all audited pier targets replay across a full year and leap-year boundary", () => {
  const dates = Array.from(
    { length: 366 + 365 },
    (_, day) => new Date(Date.UTC(2027, 0, day + 1)).toISOString().slice(0, 10),
  );
  for (const { cityId } of audit.cities) {
    for (const { speciesId, riverName } of getAuditedPierTargets(cityId)!) {
      const pair = getPierCastOpportunityPairV5({
        cityId,
        speciesId,
        auditedTargets: true,
      });
      assert.ok(pair, `${cityId}/${speciesId}`);
      const ceiling = Math.max(
        ...pair.modes.map((mode) => mode.fisheryStrength),
      );
      let previousAvailability: number | null = null;
      let hasPeak = false;
      for (const localDate of dates) {
        const key = `${cityId}/${speciesId}/${localDate}`;
        const [poor, fair, ideal] = [0, 0.5, 1].map((value) =>
          evaluate(cityId, speciesId, localDate, value)!
        );
        assert.ok(poor && fair && ideal, key);
        assert.equal(poor.timing, ideal.timing, key);
        assert.ok(
          ideal.phaseAvailability >= 0 && ideal.phaseAvailability <= 1,
          key,
        );
        if (riverName) {
          assert.deepEqual([poor.score, fair.score, ideal.score], [
            null,
            null,
            null,
          ], key);
        } else if (!ideal.closed) {
          const potentials = evaluatePierCastV3ModePotentials({
            localDate,
            modes: pair.modes,
          });
          const maximum = Math.max(
            ...potentials.map((mode) => mode.seasonalPotential),
          );
          assert.ok(
            poor.score! >= 1 && poor.score! <= fair.score! &&
              fair.score! <= ideal.score!,
            key,
          );
          assert.ok(
            Math.abs(ideal.score! - maximum) < 1e-9 &&
              ideal.score! <= ceiling + 1e-9,
            key,
          );
        } else {
          assert.equal(ideal.score, null, key);
        }
        if (localDate.endsWith("01-01") && previousAvailability !== null) {
          assert.ok(
            Math.abs(ideal.phaseAvailability - previousAvailability) < 0.12,
            key,
          );
        }
        previousAvailability = ideal.phaseAvailability;
        hasPeak ||= ideal.timing === "peak";
      }
      assert.ok(hasPeak, `${cityId}/${speciesId}`);
    }
  }
});

test("Alpena lists Atlantic salmon and steelhead among its primary targets with distinct water sources", () => {
  const snapshot = outlook("2027-04-10", 8);
  const report = projectPierCastConditionsCityReportV4(
    snapshot,
    "alpena_mi",
    "steelhead",
  );
  const groups = splitPierCastCitySpeciesCards(
    buildPierCastCitySpeciesCards(report),
    report.cityId,
  );
  const atlantic = groups.mainTargets.find((card) =>
    card.speciesId === "atlantic_salmon"
  );
  const steelhead = groups.mainTargets.find((card) =>
    card.speciesId === "steelhead"
  );
  assert.equal(atlantic?.rated, true);
  assert.equal(atlantic?.seasonLine, "Peak window");
  assert.equal(atlantic?.waterLine, "Excellent fit");
  assert.equal(steelhead?.seasonLine, "Thunder Bay River · Peak window");
  assert.equal(steelhead?.rated, false);
  assert.equal(steelhead?.fit, null);
  assert.equal(report.currentTemperature?.temperatureC, 8);

  const map = projectPierCastConditionsMapV4(snapshot, "steelhead");
  const alpena = map.cities.find((city) => city.cityId === "alpena_mi")!;
  assert.equal(alpena.temperatureTimeline[0]?.temperatureC, 8);
  assert.equal(
    alpena.selectedSpecies?.frames[0]?.thermalMatch.temperatureC,
    null,
  );
  assert.equal(
    alpena.selectedSpecies?.frames[0]?.rankingDisposition,
    "unranked",
  );
  assert.ok(
    report.dailyOutlook?.every((day) => day.best?.speciesId !== "steelhead"),
  );
  assert.equal(
    evaluate("alpena_mi", "atlantic_salmon", "2027-10-17", 1)?.band,
    "poor",
  );
  assert.equal(
    evaluate("alpena_mi", "steelhead", "2027-10-29", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("alpena_mi", "steelhead", "2027-12-09", 1)?.timing,
    "past",
  );
  assert.equal(
    evaluate("alpena_mi", "steelhead", "2027-08-03", 1)?.timing,
    "off",
  );

  const structures = addAuditedPierStructures("alpena_mi", []);
  assert.equal(
    structures[0]?.structureId,
    "alpena_lamarre_park_fishing_platform",
  );
  assert.equal(addAuditedPierStructures("alpena_mi", structures), structures);
  assert.deepEqual(addAuditedPierStructures("rogers_city_mi", []), []);
});

test("Lexington coho can be Limited at both peaks and an old lake-trout row cannot return", () => {
  for (const date of ["2027-04-19", "2027-10-14"]) {
    const coho = evaluate("lexington_mi", "coho_salmon", date, 1);
    assert.equal(coho?.timing, "peak");
    assert.equal(coho?.band, "poor");
  }
  const taper = evaluate("lexington_mi", "steelhead", "2027-11-16", 1);
  assert.equal(taper?.timing, "past");
  assert.equal(taper?.band, "good");
  assert.equal(evaluate("lexington_mi", "steelhead", "2027-11-26", 1)?.band, "fair");
  const date = "2027-10-14";
  const previous = outlook(date, 11, false);
  const filtered = projectPierCastCityReportLabelsV5(
    projectPierCastConditionsCityReportV4(
      previous,
      "lexington_mi",
      "lake_trout",
    ),
    true,
  );
  assert.equal(evaluate("lexington_mi", "lake_trout", date, 1), null);
  assert.notEqual(filtered.selectedSpeciesId, "lake_trout");
  assert.ok(filtered.species.every((row) => row.speciesId !== "lake_trout"));
  assert.ok(
    projectPierCastLeaderboardV5(
      projectPierCastConditionsLeaderboardV4(previous, "lake_trout"),
      true,
    ).cities.every((row) => row.cityId !== "lexington_mi"),
  );
});

test("Caseville winter burbot can lead the report and calendar while My Piers shows trout and salmon", () => {
  const snapshot = outlook("2027-12-12", 1);
  const report = projectPierCastConditionsCityReportV4(
    snapshot,
    "caseville_mi",
    "burbot",
  );
  const band = report.species.find((row) => row.speciesId === "burbot")!;
  const board = projectPierCastConditionsLeaderboardV4(snapshot, "burbot");
  const caseville = board.cities.find((row) => row.cityId === "caseville_mi")!;
  const catalogCity = {
    cityId: "caseville_mi",
    targetAuditVersion: PIER_CAST_TARGET_AUDIT,
    supportedSpeciesIds: report.species.map((row) => row.speciesId),
  } as PierCastConditionsCatalogCityV4;
  assert.equal(timing(band), "pier_cast_v5_timing:peak");
  assert.equal(band.thermalMatch.band, "excellent");
  assert.equal(caseville.seasonalOutlook.band, band.seasonalOutlook.band);
  assert.equal(caseville.thermalMatch.band, band.thermalMatch.band);
  assert.equal(report.dailyOutlook?.[0]?.best?.speciesId, "burbot");
  assert.equal(
    pierCastCityTopPick(report.species, report.cityId, true)?.speciesId,
    "burbot",
  );
  assert.equal(pickPierCastTopSalmonid(catalogCity, [board]), null);
  assert.equal(
    pickPierCastTopSalmonid(catalogCity, [
      projectPierCastConditionsLeaderboardV4(snapshot, "lake_trout"),
    ])?.speciesId,
    "lake_trout",
  );
  assert.equal(
    buildPierCastCityCalendar({
      report,
      weather: [],
      now: Date.parse(report.generatedAt),
    })[1]?.best?.speciesId,
    "burbot",
  );
  assert.equal(
    projectPierCastConditionsMapV4(snapshot, "burbot").cities
      .find((row) => row.cityId === "caseville_mi")?.selectedSpecies?.frames[0]
      ?.thermalMatch.band,
    "excellent",
  );
});

test("the original Caseville report displays burbot after adapting an older Edge response", () => {
  const legacy = projectPierCastConditionsCityReportV4(
    outlook("2026-12-09", 4, false),
    "caseville_mi",
    "lake_trout",
  );
  assert.equal(legacy.species.some((row) => row.speciesId === "burbot"), false);

  const updated = adaptPierCastCityReportToAuditedTargets(legacy);
  const report = projectPierCastCityReportLabelsV5(updated, true);
  const cards = buildPierCastCitySpeciesCards(report);
  const burbot = splitPierCastCitySpeciesCards(cards, report.cityId).mainTargets
    .find((row) => row.speciesId === "burbot");
  assert.equal(report.targetAuditVersion, PIER_CAST_TARGET_AUDIT);
  assert.ok(burbot);
  assert.equal(
    timing(report.species.find((row) => row.speciesId === "burbot")!),
    "pier_cast_v5_timing:peak",
  );
  assert.deepEqual(report.source, legacy.source);
  assert.deepEqual(report.temperatureTimeline, legacy.temperatureTimeline);
  const calendar = buildPierCastCityCalendar({
    report,
    weather: [],
    now: Date.parse(report.generatedAt),
  });
  assert.equal(calendar.length, 5);
  assert.ok(calendar.every((day) => day.best));
  assert.equal(adaptPierCastCityReportToAuditedTargets(updated), updated);
  assert.equal(
    adaptPierCastCityReportToAuditedTargets(updated, "burbot")
      .selectedSpeciesId,
    "burbot",
  );

  const withoutForecast = { ...legacy, temperatureTimeline: [] };
  assert.equal(
    adaptPierCastCityReportToAuditedTargets(withoutForecast),
    withoutForecast,
  );
});

test("Harbor Beach ratings reflect pier catches and Rogers City browns have two bounded windows", () => {
  const harborLakeTrout = evaluate(
    "harbor_beach_mi",
    "lake_trout",
    "2027-04-27",
    1,
  );
  assert.equal(harborLakeTrout?.timing, "peak");
  assert.equal(harborLakeTrout?.band, "poor");
  assert.equal(
    evaluate("harbor_beach_mi", "lake_trout", "2027-05-24", 1)?.timing,
    "past",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "lake_trout", "2027-07-20", 1)?.timing,
    "off",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "lake_trout", "2027-11-09", 1)?.timing,
    "off",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "steelhead", "2027-05-16", 1)?.band,
    "poor",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "steelhead", "2027-05-16", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "brown_trout", "2027-04-20", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "smallmouth_bass", "2027-07-10", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "walleye", "2027-05-24", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "walleye", "2027-10-09", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harbor_beach_mi", "lake_whitefish", "2027-11-09", 1),
    null,
  );

  const springBrown = evaluate(
    "rogers_city_mi",
    "brown_trout",
    "2027-04-22",
    1,
  );
  const fallBrown = evaluate("rogers_city_mi", "brown_trout", "2027-10-11", 1);
  assert.equal(springBrown?.timing, "peak");
  assert.equal(springBrown?.band, "fair");
  assert.equal(fallBrown?.timing, "peak");
  assert.equal(fallBrown?.band, "poor");
  assert.equal(
    evaluate("rogers_city_mi", "brown_trout", "2027-11-21", 1)?.timing,
    "past",
  );
  assert.equal(
    evaluate("rogers_city_mi", "brown_trout", "2027-12-20", 1)?.timing,
    "off",
  );
});

test("Caseville lake trout can peak in spring and winter and leave a taper between runs", () => {
  const winter = evaluate("caseville_mi", "lake_trout", "2027-12-16", 1);
  const spring = evaluate("caseville_mi", "lake_trout", "2027-04-24", 1);
  assert.equal(winter?.timing, "peak");
  assert.equal(spring?.timing, "peak");
  assert.ok(winter!.score! > spring!.score!);
  assert.equal(
    evaluate("caseville_mi", "lake_trout", "2027-05-16", 1)?.timing,
    "past",
  );
  assert.equal(
    evaluate("caseville_mi", "lake_trout", "2027-08-04", 1)?.timing,
    "off",
  );
  assert.equal(
    evaluate("caseville_mi", "lake_trout", "2027-12-16", null)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("caseville_mi", "lake_trout", "2027-12-16", null)?.score,
    null,
  );
});

test("Lexington keeps the original Top Pick, species ratings, and five modeled daily picks", () => {
  const snapshot = outlook("2027-04-19", 9);
  const report = projectPierCastConditionsCityReportV4(
    snapshot,
    "lexington_mi",
    "coho_salmon",
  );
  const coho = report.species.find((row) => row.speciesId === "coho_salmon")!;
  assert.equal(timing(coho), "pier_cast_v5_timing:peak");
  assert.equal(coho.rankingDisposition, "ranked");
  assert.equal(coho.seasonalOutlook.band, "poor");
  const december = projectPierCastConditionsCityReportV4(
    outlook("2026-12-09", 5.8),
    "lexington_mi",
    "atlantic_salmon",
  );
  const calendar = buildPierCastCityCalendar({
    report: december,
    weather: [],
    now: Date.parse(december.generatedAt),
  });
  assert.ok(pierCastCityTopPick(december.species, "lexington_mi", true));
  assert.equal(calendar.length, 5);
  assert.ok(calendar.every((entry) => entry.best));
  const cohoCard = buildPierCastCitySpeciesCards(december).find((card) =>
    card.speciesId === "coho_salmon"
  );
  assert.equal(cohoCard?.rated, true);
  assert.equal(cohoCard?.band, "usually_off");
  assert.equal(cohoCard?.seasonLine, "Outside main window");
  const options = projectPierCastTargetSpeciesSummariesV5({
    leaderboard: projectPierCastConditionsLeaderboardV4(snapshot, null),
    map: projectPierCastConditionsMapV4(snapshot, null),
    auditedTargets: true,
  });
  const cohoBoard = projectPierCastConditionsLeaderboardV4(
    snapshot,
    "coho_salmon",
  );
  assert.equal(
    options.targetSpecies.find((row) => row.speciesId === "coho_salmon")
      ?.availableCityCount,
    cohoBoard.cities.filter((row) => row.rankingDisposition === "ranked")
      .length,
  );
});

test("the report uses the original section copy and expansion control", () => {
  const screen = readFileSync(
    new URL(
      "../components/pier-cast/PierCastConditionsUI.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    screen,
    /Today’s opportunity, season timing, and water fit for every species/,
  );
  assert.match(
    screen,
    /expanded \? "Show main targets" : `Show all \$\{cards\.length\} species`/,
  );
  assert.doesNotMatch(
    screen,
    /speciesGroup|Show \$\{otherSpecies\.length\} secondary targets|pierCastReportAccessNotice/,
  );
});

test("northern Lake Huron keeps shore windows, whitefish holds, and the Rogers City lake-trout closure", () => {
  assert.equal(
    evaluate("rogers_city_mi", "lake_trout", "2027-04-27", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("rogers_city_mi", "lake_trout", "2027-10-01", 1)?.closed,
    true,
  );
  assert.equal(
    evaluate("rogers_city_mi", "lake_trout", "2027-12-09", 1)?.score,
    null,
  );
  assert.equal(
    evaluate("harrisville_mi", "coho_salmon", "2027-04-23", 1)?.band,
    "poor",
  );
  assert.equal(
    evaluate("harrisville_mi", "coho_salmon", "2027-10-08", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("harrisville_mi", "coho_salmon", "2027-02-01", 1)?.timing,
    "off",
  );
  assert.equal(evaluate("harrisville_mi", "lake_trout", "2027-05-06", 1), null);
  assert.equal(
    evaluate("harrisville_mi", "lake_whitefish", "2027-11-19", 1),
    null,
  );
  assert.equal(
    evaluate("alpena_mi", "lake_whitefish", "2027-11-19", 1)?.timing,
    "peak",
  );
  assert.equal(
    evaluate("alpena_mi", "lake_whitefish", "2027-11-19", 1)?.band,
    "poor",
  );
  assert.equal(
    evaluate("alpena_mi", "lake_whitefish", "2027-07-01", 1)?.timing,
    "off",
  );
});

test("burbot keeps a cold-water fit while the local summer pier opportunity is off", () => {
  const fahrenheitFit = (fahrenheit: number) =>
    pierCastTemperatureSuitabilityV5("burbot", (fahrenheit - 32) * 5 / 9);
  assert.equal(fahrenheitFit(32), 1);
  assert.equal(fahrenheitFit(50), 1);
  assert.ok(fahrenheitFit(55)! < fahrenheitFit(50)!);
  assert.ok(fahrenheitFit(62)! < fahrenheitFit(55)!);
  assert.ok(fahrenheitFit(68)! < fahrenheitFit(62)!);
  assert.equal(
    evaluate("caseville_mi", "burbot", "2027-08-10", fahrenheitFit(39))?.timing,
    "off",
  );
  assert.equal(
    evaluate("tawas_city_mi", "burbot", "2027-02-09", fahrenheitFit(39)),
    null,
  );
  assert.equal(
    evaluate("tawas_city_mi", "lake_whitefish", "2027-11-30", 1),
    null,
  );
});

test("Oscoda burbot appear as a Limited secondary target in November", () => {
  const report = projectPierCastConditionsCityReportV4(
    outlook("2027-11-21", 6),
    "oscoda_mi",
    "burbot",
  );
  const groups = splitPierCastCitySpeciesCards(
    buildPierCastCitySpeciesCards(report),
    report.cityId,
  );
  const burbot = groups.otherSpecies.find((card) =>
    card.speciesId === "burbot"
  );
  assert.equal(burbot?.seasonLine, "Peak window");
  assert.equal(burbot?.band, "poor");
  assert.equal(burbot?.waterLine, "Excellent fit");
  assert.equal(
    evaluate("oscoda_mi", "burbot", "2027-12-11", 1)?.timing,
    "past",
  );
  assert.equal(evaluate("oscoda_mi", "burbot", "2027-07-15", 1)?.timing, "off");
  assert.equal(evaluate("oscoda_mi", "burbot", "2027-02-15", 1)?.timing, "off");
});

test("Oscoda lake whitefish are Limited in November and unavailable as a summer target", () => {
  const report = projectPierCastConditionsCityReportV4(
    outlook("2027-11-17", 6),
    "oscoda_mi",
    "lake_whitefish",
  );
  const whitefish = buildPierCastCitySpeciesCards(report).find((card) =>
    card.speciesId === "lake_whitefish"
  );
  assert.equal(whitefish?.seasonLine, "Peak window");
  assert.equal(whitefish?.band, "poor");
  assert.equal(whitefish?.waterLine, "Excellent fit");
  assert.equal(
    evaluate("oscoda_mi", "lake_whitefish", "2027-07-15", 1)?.timing,
    "off",
  );
  assert.equal(evaluate("oscoda_mi", "round_whitefish", "2027-11-17", 1), null);
  assert.equal(
    evaluate("oscoda_mi", "lake_trout", "2027-11-08", 1)?.band,
    "poor",
  );
});
