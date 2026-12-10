import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildPierCastConditionsV4Outlook,
  projectPierCastConditionsCityReportV4,
} from "../supabase/functions/_shared/pierCastEngine/pipeline/conditionsV4";
import {
  buildPierCastChartModel,
  buildPierCastCityCalendar,
  buildPierCastCitySpeciesCards,
  buildPierCastHourlyStrip,
  buildPierCastShiftCards,
  pierCastCityPrimeCount,
  pierCastCityTopPick,
  pierCastCompass,
  orderPierCastCitySpecies,
  splitPierCastCitySpeciesCards,
  pierCastTimelinePoints,
} from "../lib/pierCastCityReportPresentation";
import type {
  PierCastSeasonalBandV4,
  PierCastSpeciesConditionsReadV4,
} from "../lib/pierCastConditionsV4";
import type { PierCastSpeciesId } from "../lib/pierCastContracts";

/* A Ludington-like fall week: a sharp drop into Wednesday evening, then recovery. */
const START = Date.parse("2026-09-29T20:00:00Z");
const NOW = START + 10 * 60_000;
const CITY_IDS = ["ludington_mi", "grand_haven_mi", "chicago_il", "frankfort_elberta_mi"];
const KNOTS: Array<[number, number]> = [
  [0, 61.8], [10, 58.4], [20, 55.6], [27, 53.1], [36, 55.4], [47, 59.1],
  [60, 56.9], [72, 57.8], [88, 59.4], [100, 58.6], [120, 58.9],
];
const toC = (f: number) => (f - 32) * 5 / 9;
function rankedSpecies(
  speciesId: PierCastSpeciesId,
  band: PierCastSeasonalBandV4,
  thermalValue: number,
): PierCastSpeciesConditionsReadV4 {
  return {
    speciesId,
    seasonalOutlook: {
      status: "available",
      value: 0.8,
      band,
      stage: "active",
      trend: "steady",
      profileId: "test-profile",
      basis: "regional",
      localDate: "2026-09-29",
      reasonCodes: [],
    },
    thermalMatch: {
      status: "available",
      value: thermalValue,
      band: "excellent",
      temperatureC: 12,
      optimumRangeC: [11, 13],
      distanceFromOptimumC: 0,
      curveId: "test-curve",
      validAt: new Date(START).toISOString(),
      sourceKind: "model",
      reasonCodes: [],
    },
    targetingEligibility: "eligible",
    rankingDisposition: "ranked",
    localFisheryContext: null,
    reasonCodes: [],
  };
}
function tempAt(hour: number): number {
  let k = 0;
  while (k < KNOTS.length - 2 && hour > KNOTS[k + 1]![0]) k += 1;
  const [h0, t0] = KNOTS[k]!;
  const [h1, t1] = KNOTS[k + 1]!;
  return t0 + (t1 - t0) * (hour - h0) / (h1 - h0);
}
function timeline(offsetF: number) {
  return Array.from({ length: 121 }, (_, hour) => ({
    validAt: new Date(START + hour * 3_600_000).toISOString(),
    temperatureC: toC(tempAt(hour) + offsetF),
  }));
}
function report() {
  const outlook = buildPierCastConditionsV4Outlook({
    generatedAt: new Date(START).toISOString(),
    source: {
      status: "fresh_archived_complete_cycle",
      productId: "NOAA_NOS_LMHOFS_REGULARGRID",
      issuedAt: new Date(START - 3 * 3_600_000).toISOString(),
      fetchedAt: new Date(START).toISOString(),
      cycleAgeHours: 3,
    },
    cities: CITY_IDS.map((cityId, index) => ({
      cityId,
      temperatureTimeline: timeline(index),
      dates: [{ localDate: "2026-09-29" }],
    })),
  } as never);
  return projectPierCastConditionsCityReportV4(outlook, "ludington_mi", "chinook_salmon");
}
const weather = Array.from({ length: 144 }, (_, hour) => {
  const iso = new Date(Date.UTC(2026, 8, 29, hour)).toISOString().slice(0, 13) + ":00";
  return {
    localTime: iso,
    airTemperatureF: 55 + (hour % 24) / 2,
    windSpeedMph: 8 + (hour % 5),
    windDirectionDegrees: (hour * 30) % 360,
  };
});

test("server city report adds a daily outlook and species standings", () => {
  const read = report();
  assert.ok(read.dailyOutlook && read.dailyOutlook.length >= 5);
  assert.equal(read.dailyOutlook[0]!.localDate, "2026-09-29");
  assert.equal(read.dailyOutlook[0]!.temperatureBasis, "current");
  for (const day of read.dailyOutlook.slice(1)) {
    assert.equal(day.temperatureBasis, "daily_mean");
    assert.ok(day.temperatureRangeC[0] <= day.temperatureRangeC[1]);
  }
  const top = pierCastCityTopPick(read.species, read.cityId);
  assert.ok(top);
  assert.ok(read.speciesStandings && read.speciesStandings.length === read.species.length);
  for (const standing of read.speciesStandings) {
    assert.ok(standing.rank === null || standing.rank <= standing.rankedCityCount);
  }
});

test("five-day calendar shows a species and rating word per day, never a score", () => {
  const read = report();
  const days = buildPierCastCityCalendar({ report: read, weather, now: NOW });
  assert.equal(days.length, 5);
  assert.equal(days[0]!.label, "TODAY");
  assert.equal(
    days[0]!.best?.speciesId,
    pierCastCityTopPick(read.species, read.cityId)?.speciesId,
  );
  assert.equal(days[1]!.label, "WED");
  for (const day of days) {
    assert.ok(day.best, `${day.localDate} has a best species`);
    assert.match(day.waterRange ?? "", /^\d+–\d+°$/);
    assert.ok(day.airHighF !== null && day.airLowF !== null);
    assert.equal("score" in day, false);
  }
});

test("the strongest available species leads regardless of research tier", () => {
  const species = [
    rankedSpecies("walleye", "excellent", 1),
    rankedSpecies("lake_trout", "good", 0.8),
    rankedSpecies("freshwater_drum", "fair", 0.7),
  ];
  assert.equal(orderPierCastCitySpecies(species)[0]!.speciesId, "walleye");
  assert.equal(pierCastCityTopPick(species)?.speciesId, "walleye");
  assert.equal(pierCastCityPrimeCount(species), 1);
});

test("future calendar days recompute from local windows and ignore a stale server winner", () => {
  const read = report();
  const future = read.dailyOutlook?.[1];
  assert.ok(future);
  const altered = {
    ...read,
    dailyOutlook: read.dailyOutlook?.map((day, index) =>
      index === 1
        ? {
          ...day,
          best: {
            speciesId: "northern_pike" as const,
            seasonalBand: "excellent" as const,
            thermalBand: "excellent" as const,
          },
        }
        : day
    ),
  };
  const day = buildPierCastCityCalendar({ report: altered, weather, now: NOW })[1];
  assert.ok(day?.best);
  assert.notEqual(day.best.speciesId, "northern_pike");
});

test("calendar falls back to water ranges when an older server sends no daily outlook", () => {
  const read = { ...report(), dailyOutlook: undefined };
  const days = buildPierCastCityCalendar({ report: read, weather, now: NOW });
  assert.equal(
    days[0]!.best?.speciesId,
    pierCastCityTopPick(read.species, read.cityId)?.speciesId,
  );
  assert.equal(days[1]!.best, null);
  assert.equal(days[1]!.bestUnavailable, true);
  assert.ok(days[1]!.waterRange);
});

test("species cards follow the conditions rule and carry no ranking fields", () => {
  const cards = buildPierCastCitySpeciesCards(report());
  assert.ok(cards.length > 0);
  const order = { excellent: 5, good: 4, fair: 3, poor: 2, usually_off: 1 } as const;
  const rated = cards.filter((card) => card.rated && card.band);
  for (let index = 1; index < rated.length; index += 1) {
    assert.ok(order[rated[index - 1]!.band!] >= order[rated[index]!.band!]);
  }
  for (const card of cards) {
    assert.equal("score" in card, false);
    assert.equal("standing" in card, false);
    assert.equal("rankLabel" in card, false);
    if (card.fit) {
      assert.ok(card.fit.pin >= 0 && card.fit.pin <= 1);
      assert.match(card.bestRangeLine ?? "", /^\d+–\d+°F$/);
      assert.match(card.waterLine ?? "", /^(Excellent|Good|Fair|Poor) fit$/);
    }
  }
});

test("top four include Limited opportunities and the expander keeps every other card", () => {
  const species = [
    rankedSpecies("lake_trout", "good", 0.8),
    rankedSpecies("walleye", "excellent", 1),
    rankedSpecies("steelhead", "poor", 0.5),
    rankedSpecies("freshwater_drum", "fair", 0.7),
    rankedSpecies("yellow_perch", "poor", 0.3),
    rankedSpecies("chinook_salmon", "usually_off", 0),
    { ...rankedSpecies("coho_salmon", "excellent", 1), rankingDisposition: "blocked" as const },
    { ...rankedSpecies("brown_trout", "fair", 0.8), rankingDisposition: "unranked" as const },
  ];
  const cards = buildPierCastCitySpeciesCards({ species });
  const { topSpecies, otherSpecies } = splitPierCastCitySpeciesCards(cards);
  assert.deepEqual(topSpecies.map(({ speciesId }) => speciesId), [
    "walleye", "lake_trout", "freshwater_drum", "steelhead",
  ]);
  assert.deepEqual(otherSpecies.map(({ speciesId }) => speciesId).sort(), [
    "brown_trout", "chinook_salmon", "coho_salmon", "yellow_perch",
  ]);
  const noOpportunity = cards.filter(({ speciesId }) => ["chinook_salmon", "coho_salmon"].includes(speciesId));
  assert.deepEqual(splitPierCastCitySpeciesCards(noOpportunity), { topSpecies: [], otherSpecies: noOpportunity });
});

test("hourly strip exposes the next 120 modeled hours at one-hour intervals", () => {
  const read = report();
  const slots = buildPierCastHourlyStrip({ report: read, weather, now: NOW });
  assert.equal(slots.length, 120);
  assert.equal(slots[0]!.label, "NOW");
  assert.deepEqual(slots.slice(1, 4).map((slot) => slot.label), ["5 PM", "6 PM", "7 PM"]);
  assert.ok(slots.every((slot) => slot.waterF !== null));
  assert.ok(slots.every((slot) => slot.windFrom !== null && slot.windArrowDegrees !== null));
  assert.equal(
    slots.find((slot) => slot.localDate === "2026-09-30" && slot.localHour === 0)?.label,
    "12 AM",
  );
  assert.ok(slots.slice(1).every((slot, index) =>
    Date.parse(slot.key) - Date.parse(slots[index]!.key) === 3_600_000
  ));
  assert.equal(pierCastCompass(315), "NW");
  assert.equal(pierCastCompass(0), "N");
});

test("water-temp shifts read as one plain sentence each", () => {
  const read = report();
  const shifts = buildPierCastShiftCards({ timeline: read.temperatureTimeline, timezone: read.timezone, now: NOW });
  assert.ok(shifts.length >= 1);
  const drop = shifts[0]!;
  assert.equal(drop.direction, "cooling");
  assert.equal(drop.status, "HAPPENING NOW");
  assert.match(drop.title, /^Drop of \d+\.\d°F$/);
  assert.match(drop.change, /^\d+\.\d° → \d+\.\d°F over \d+ hrs?$/);
  assert.match(drop.window, /^now to \w+ \d+ (AM|PM)$/);
  assert.ok(drop.barStart >= 0 && drop.barStart + drop.barWidth <= 1.0001);
});

test("chart model labels days on the x axis and °F on the y axis", () => {
  const read = report();
  const points = pierCastTimelinePoints(read.temperatureTimeline, read.timezone);
  const shifts = buildPierCastShiftCards({ timeline: read.temperatureTimeline, timezone: read.timezone, now: NOW });
  const model = buildPierCastChartModel({
    points,
    shifts,
    todayDate: "2026-09-29",
    layout: { width: 350, height: 262, left: 38, right: 12, top: 32, bottom: 52 },
  });
  assert.ok(model);
  assert.ok(model.yTicks.length >= 3 && model.yTicks.length <= 8);
  for (const tick of model.yTicks) assert.match(tick.label, /^\d+°$/);
  assert.ok(model.lowF <= Math.min(...points.map((point) => point.temperatureF)));
  assert.ok(model.highF >= Math.max(...points.map((point) => point.temperatureF)));
  const labels = model.days.filter((day) => day.visible).map((day) => day.label);
  assert.equal(labels[0], "TODAY");
  assert.ok(labels.includes("WED 30"));
  assert.ok(labels.includes("THU 1"));
  const wed = model.days.find((day) => day.label === "WED 30")!;
  assert.match(wed.range ?? "", /^\d+–\d+°$/);
  assert.equal(model.boundaries.length, model.days.length - 1);
  assert.ok(model.low && model.low.label.startsWith("LOW "));
  assert.ok(model.now?.label.startsWith("NOW "));
  assert.ok(model.shifts.some((shift) => shift.label === "↓ DROP"));
});

test("report screen is city-first, shows every species as a card, and has no scores", () => {
  const ui = readFileSync("components/pier-cast/PierCastConditionsUI.tsx", "utf8");
  const screen = readFileSync("app/pier-cast-review.tsx", "utf8");
  const visuals = readFileSync("components/pier-cast/PierCastVisuals.tsx", "utf8");
  const landing = readFileSync("components/pier-cast/PierCastLanding.tsx", "utf8");
  assert.doesNotMatch(ui, /PierCastTargetSelector|PierCastCoverageRequest/);
  assert.doesNotMatch(ui, /REPORT SPECIES|SELECTED SPECIES|ReportSpeciesSwitcher/);
  assert.match(ui, /onSelectReportSpecies\?:/);
  assert.match(ui, /<PierCastStatStrip/);
  assert.doesNotMatch(ui, /score\.toFixed|\/10\b/);
  assert.match(ui, /FiveDayOutlook/);
  assert.match(ui, /Supported species at \$\{report\.displayName\}/);
  assert.match(ui, /PierCastCityTemperatureChart/);
  assert.match(ui, /Water temp shifts/);
  assert.match(ui, /Show all species/);
  assert.match(ui, /NEXT 120 HRS · HOURLY/);
  assert.match(ui, /slot\.localHour === 0/);
  assert.match(ui, /CityMapLink cityName=\{report\.displayName\} onPress=\{onOpenMap\}/);
  assert.match(ui, /Water temperature · wind · alerts/);
  assert.doesNotMatch(ui, /Pick a day above|EVERY 2 HRS/);
  assert.doesNotMatch(ui, /Tile color is that species|cycle issued|productId\.replace|PierCastAccessNotice/);
  assert.match(visuals, /onResponderTerminationRequest=\{\(\) => false\}/);
  assert.doesNotMatch(visuals, /onResponderRelease=\{\(\) => setScrubIndex\(null\)\}/);
  assert.match(landing, /footer: \{ marginTop: 18 \}/);
  // 1.18: the leaderboard is retired, so a report never links into standings.
  assert.doesNotMatch(ui, /onOpenStandings|IN STANDINGS/);
  assert.match(screen, /onToggleSaved=\{\(\) => toggleSaved\(selectedCity\.cityId\)\}/);
  assert.match(screen, /openMap\(selectedCity\.cityId\)/);
});

test("an open city report disables the stack back-swipe", () => {
  const screen = readFileSync("app/pier-cast-review.tsx", "utf8");
  assert.match(screen, /<Stack\.Screen options=\{\{ gestureEnabled: !selectedCityId \}\} \/>/);
  assert.match(screen, /onPress=\{leaveReport\}/);
});

test("a one-city outlook sends no species standings", () => {
  const outlook = buildPierCastConditionsV4Outlook({
    generatedAt: new Date(START).toISOString(),
    source: {
      status: "fresh_archived_complete_cycle",
      productId: "NOAA_NOS_LMHOFS_REGULARGRID",
      issuedAt: new Date(START - 3 * 3_600_000).toISOString(),
      fetchedAt: new Date(START).toISOString(),
      cycleAgeHours: 3,
    },
    cities: [{ cityId: "ludington_mi", temperatureTimeline: timeline(0), dates: [{ localDate: "2026-09-29" }] }],
  } as never);
  const read = projectPierCastConditionsCityReportV4(outlook, "ludington_mi", "chinook_salmon");
  assert.deepEqual(read.speciesStandings, []);
  assert.ok(buildPierCastCitySpeciesCards(read).every((card) =>
    !("standing" in card) && !("rankLabel" in card)
  ));
});
