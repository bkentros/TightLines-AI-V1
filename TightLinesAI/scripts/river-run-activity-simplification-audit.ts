import { strict as assert } from "node:assert";
import {
  addDays,
  fetchMonitorMyWatershedTemperature,
  fetchUsgsDailyFlowBaselineObservations,
  fetchUsgsDailyWaterTemperatureObservations,
  parseMonitorMyWatershedTemperature,
  resolveActiveRunWindow,
  resolveAdminOverrideBand,
  resolveFlowTrendSignal,
  resolveRunStage,
  resolveTemperatureTrendSignal,
  RIVER_RUN_RIVER_PROFILES,
  RIVER_RUN_RUN_PROFILES,
  scoreActivity,
} from "../supabase/functions/_shared/riverRunEngine/index.ts";
import type {
  ActivityScoreInput,
  ActivityWeatherHour,
} from "../supabase/functions/_shared/riverRunEngine/scoring/activity.ts";

const FIRST_SEASON = 2021;
const LAST_SEASON = 2025;
const FROM = "2021-07-01";
const THROUGH = "2026-03-02";
const RUN_IDS = [
  "betsie_fall_chinook",
  "betsie_fall_coho",
  "betsie_fall_steelhead",
  "pere_marquette_fall_chinook",
  "pere_marquette_fall_coho",
  "pere_marquette_fall_steelhead",
  "betsie_winter_steelhead",
  "pere_marquette_winter_steelhead",
  "milwaukee_winter_steelhead",
  "milwaukee_winter_brown_trout",
] as const;

// Declare the candidate and sensitivity checks before replaying any results.
// These are product decision thresholds, not fitted fish-behavior parameters.
const MIN_DAYLIGHT_HOURS = 2;
const MIN_LIGHT_GAP = 20; // W/m² before awarding a clear edge.
const LIGHT_SENSITIVITY_FRACTION = 0.10;
const LIGHT_SENSITIVITY_FLOOR = 20; // W/m² on dim days.
const LEGACY_CLOSE_SCORE_GAP = 5; // Points, only for comparison with the old model.
const FALL_SLOTS = [[5, 9], [9, 13], [13, 17], [17, 21]] as const;

const targets = RUN_IDS.map((runId) => {
  const run = RIVER_RUN_RUN_PROFILES.find((item) => item.runId === runId);
  assert(run?.activity, `Missing Activity for ${runId}`);
  const river = RIVER_RUN_RIVER_PROFILES.find((item) =>
    item.riverId === run.riverId
  );
  assert(river, `Missing river for ${runId}`);
  const scope = run.activity.inputReach;
  const weather = river.weatherPoints.find((point) =>
    scope
      ? scope.weatherPointIds.includes(point.weatherPointId)
      : point.role === "primary"
  );
  assert(weather, `Missing weather point for ${runId}`);
  const gauge = river.hydraulicSources.find((source) =>
    scope
      ? scope.hydraulicSourceIds.includes(source.sourceId)
      : source.role === "primary"
  );
  const priority = scope?.waterTemperatureSourceIds ??
    run.waterTemperature?.sourcePriority ?? [];
  // The earlier PM fall replay used the primary recorder. Winter used priority
  // selection and kept lagged comparisons tied to the selected recorder.
  const sourceIds = run.season === "fall" ? priority.slice(0, 1) : priority;
  const sensors = sourceIds.map((id) => {
    const sensor = river.waterTemperatureSources.find((source) =>
      source.sourceId === id
    );
    assert(sensor, `Missing temperature source ${id}`);
    return sensor;
  });
  return { run, river, rules: run.activity, weather, gauge, sensors };
});

type Target = (typeof targets)[number];
type Inputs = {
  weatherByPoint: Record<string, ActivityWeatherHour[]>;
  flowBySite: Record<string, Record<string, number | null>>;
  temperatureBySource: Record<string, Record<string, number | null>>;
};

async function fetchWeather(target: Target): Promise<ActivityWeatherHour[]> {
  const params = new URLSearchParams({
    latitude: String(target.weather.lat),
    longitude: String(target.weather.lon),
    start_date: FROM,
    end_date: THROUGH,
    timezone: "UTC",
    precipitation_unit: "inch",
    temperature_unit: "fahrenheit",
    hourly:
      "precipitation,cloud_cover,shortwave_radiation,shortwave_radiation_clear_sky,temperature_2m,is_day",
  });
  const response = await fetch(
    `https://archive-api.open-meteo.com/v1/archive?${params}`,
    {
      signal: AbortSignal.timeout(45_000),
    },
  );
  assert(
    response.ok,
    `Open-Meteo ${target.weather.weatherPointId}: ${response.status}`,
  );
  const data = await response.json() as {
    hourly: { time: string[] } & Record<string, (number | null | string)[]>;
  };
  const hourly = data.hourly;
  const local = timezoneFormatter(target.river.timezone);
  const fetchNumber = (name: string, index: number) => {
    const value = hourly[name]?.[index];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  return hourly.time.map((time, index) => ({
    time_local: localTime(`${time}Z`, local),
    cloud_cover_pct: fetchNumber("cloud_cover", index),
    shortwave_w_m2: fetchNumber("shortwave_radiation", index),
    clear_sky_shortwave_w_m2: fetchNumber(
      "shortwave_radiation_clear_sky",
      index,
    ),
    precipitation_in: fetchNumber("precipitation", index),
    temperature_2m_f: fetchNumber("temperature_2m", index),
    is_day: fetchNumber("is_day", index),
  }));
}

function timezoneFormatter(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

function localTime(time: string, formatter: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(time)).map((
      part,
    ) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

async function fetchTemperature(
  sensor: Target["sensors"][number],
  river: Target["river"],
): Promise<Record<string, number | null>> {
  if (sensor.provider === "USGS") {
    const daily = await fetchUsgsDailyWaterTemperatureObservations({
      fetchFn: fetch,
      sourceId: sensor.sourceId,
      siteId: sensor.siteId,
      startDate: FROM,
      endDate: THROUGH,
    });
    return Object.fromEntries(
      daily.map((item) => [item.localDate, item.waterTempF]),
    );
  }
  assert.equal(
    sensor.provider,
    "MONITOR_MY_WATERSHED",
    `Unsupported source ${sensor.sourceId}`,
  );
  const cohorts = await Promise.all(
    Array.from({ length: LAST_SEASON + 2 - FIRST_SEASON }, (_, index) => {
      const year = FIRST_SEASON + index;
      const end = year === LAST_SEASON + 1
        ? `${THROUGH}T23:59:59.000Z`
        : `${year}-12-31T23:59:59.000Z`;
      return fetchMonitorMyWatershedTemperature({
        fetchFn: fetch,
        source: sensor,
        endAtUtc: end,
        lookbackDays: year === LAST_SEASON + 1 ? 62 : 366,
      });
    }),
  );
  const readings = new Map<string, number>();
  for (const csv of cohorts) {
    if (!csv) continue;
    for (
      const sample of parseMonitorMyWatershedTemperature({
        csv,
        source: sensor,
      }).observations
    ) {
      readings.set(sample.observedAt, sample.waterTempF);
    }
  }
  const local = timezoneFormatter(river.timezone);
  const daily = new Map<string, number[]>();
  for (const [time, temperature] of readings) {
    const day = localTime(time, local).slice(0, 10);
    if (day < FROM || day > THROUGH) continue;
    const values = daily.get(day) ?? [];
    values.push(temperature);
    daily.set(day, values);
  }
  return Object.fromEntries(
    [...daily].map(([date, values]) => [date, median(values)]),
  );
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const center = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[center]
    : (sorted[center - 1] + sorted[center]) / 2;
}

type Slot = readonly [number, number];
type LightWindow = {
  id: string;
  typical: number;
  low: number;
  high: number;
  hours: number;
};

function hourOf(hour: ActivityWeatherHour) {
  return Number(hour.time_local.slice(11, 13));
}

function daylight(hour: ActivityWeatherHour): boolean {
  return hour.is_day === 1 ||
    (hour.is_day == null && (hour.shortwave_w_m2 ?? 0) > 5);
}

function winterSlots(hours: ActivityWeatherHour[]): Slot[] {
  const daylightHours = hours.filter(daylight).map(hourOf);
  if (!daylightHours.length) return [];
  const start = Math.min(...daylightHours);
  const span = Math.max(...daylightHours) + 1 - start;
  const count = Math.min(3, span);
  return Array.from({ length: count }, (_, index) => [
    start + Math.floor(index * span / count),
    start + Math.floor((index + 1) * span / count),
  ]);
}

function lightWindows(
  hours: ActivityWeatherHour[],
  slots: readonly Slot[],
): LightWindow[] {
  return slots.flatMap(([start, end]) => {
    const reliable = hours.filter((hour) =>
      daylight(hour) && hourOf(hour) >= start && hourOf(hour) < end &&
      hour.shortwave_w_m2 != null && hour.shortwave_w_m2 >= 0
    );
    if (reliable.length < MIN_DAYLIGHT_HOURS) return [];
    const radiation = (direction: number) =>
      median(reliable.map((hour) => {
        // The archive can omit clear-sky radiation. Perturb the actual light by
        // at least 20 W/m², using a clear-sky scale whenever it is supplied.
        const actual = hour.shortwave_w_m2!;
        const uncertainty = Math.max(
          LIGHT_SENSITIVITY_FLOOR,
          (hour.clear_sky_shortwave_w_m2 ?? actual) *
            LIGHT_SENSITIVITY_FRACTION,
        );
        return Math.max(0, actual + direction * uncertainty);
      }));
    return [{
      id: `${String(start).padStart(2, "0")}-${String(end).padStart(2, "0")}`,
      typical: radiation(0),
      low: radiation(-1),
      high: radiation(1),
      hours: reliable.length,
    }];
  }).toSorted((a, b) => a.typical - b.typical);
}

function lightDecision(windows: LightWindow[]) {
  const [best, second, ...others] = windows;
  if (!best || !second) {
    return {
      best: null,
      naive: null,
      sensitive: false,
      reason: "insufficient_light" as const,
    };
  }
  const close = second.typical - best.typical < MIN_LIGHT_GAP;
  const sensitive = [second, ...others].some((window) =>
    window.low <= best.high
  );
  return {
    best: close || sensitive ? null : best.id,
    naive: best.id,
    sensitive,
    reason: close
      ? "near_tie" as const
      : sensitive
      ? "cloud_sensitive" as const
      : "clear_edge" as const,
  };
}

function scoreInput(
  target: Target,
  date: string,
  byDate: Map<string, ActivityWeatherHour[]>,
  inputs: Inputs,
) {
  const { run, rules, gauge, sensors } = target;
  const waterDay = sensors.find((sensor) =>
    inputs.temperatureBySource[sensor.sourceId]?.[date] != null
  );
  const temperatures = waterDay
    ? inputs.temperatureBySource[waterDay.sourceId]
    : {};
  const waterTempF = temperatures[date] ?? null;
  const temp24 = temperatures[addDays(date, -1)];
  const temp72 = temperatures[addDays(date, -3)];
  const flowHistory = gauge ? inputs.flowBySite[gauge.siteId] ?? {} : {};
  const flow = flowHistory[date];
  const priorFlow = flowHistory[addDays(date, -1)];
  const useFlow = rules.weights.riverBehavior > 0 && flow != null;
  const trendLimits = rules.hydraulicTrend ?? (run.push && {
    rising24h: run.push.hydraulic.rising24h,
    meaningfulRise24h: run.push.hydraulic.meaningfulRise24h,
    sharpRise24h: run.push.hydraulic.sharpRise24h,
  });
  const stage = resolveRunStage(run, date);
  const weather = byDate.get(date) ?? [];
  const hourlyWeather = rules.winterTemperatureMode === "air_temperature_proxy"
    ? [-3, -2, -1, 0].flatMap((lag) => byDate.get(addDays(date, lag)) ?? [])
    : run.season === "fall"
    ? weather.filter((hour) => hourOf(hour) >= 5 && hourOf(hour) < 21)
    : weather;
  const score: ActivityScoreInput = {
    rules,
    requestDate: date,
    targetDate: date,
    runStage: stage.stage,
    staging: stage.stagingContext,
    copyStrategy: stage.copyStrategy,
    fallEntryComplete: stage.label === "Fall entry complete",
    seasonNotStarted: date < stage.window.preRunStartDate,
    monitoringStartDate: stage.window.stagingStartDate,
    refreshSlot: "04:00",
    waterTempF,
    weatherFreshness: weather.length >= 20 ? "fresh" : "missing",
    waterTemperatureFreshness: waterTempF == null ? "missing" : "fresh",
    temperatureTrend:
      waterDay && waterTempF != null && temp24 != null && temp72 != null
        ? resolveTemperatureTrendSignal({
          sourceType: waterDay.sourceType,
          delta24hF: waterTempF - temp24,
          delta72hF: waterTempF - temp72,
          hasEnoughValues: true,
        }).rawSignal
        : "neutral_missing",
    gaugeFreshness: useFlow ? "fresh" : "missing",
    flowBand: useFlow && run.fishabilityBands
      ? resolveAdminOverrideBand(flow, run.fishabilityBands)
      : undefined,
    currentHydraulicValue: useFlow ? flow : undefined,
    fishabilityBands: run.fishabilityBands,
    flowSignal: useFlow && priorFlow != null
      ? resolveFlowTrendSignal({
        currentValue: flow,
        value24hAgo: priorFlow,
        rising24hAbsolute: trendLimits?.rising24h.absolute,
        rising24hPercent: trendLimits?.rising24h.percent,
        meaningfulRise24hAbsolute: trendLimits?.meaningfulRise24h.absolute,
        meaningfulRise24hPercent: trendLimits?.meaningfulRise24h.percent,
        sharpRise24hAbsolute: trendLimits?.sharpRise24h.absolute,
        sharpRise24hPercent: trendLimits?.sharpRise24h.percent,
      }).rawSignal
      : "unknown",
    hourlyWeather,
  };
  const completeObservedInputs =
    (!gauge || (flow != null && priorFlow != null)) &&
    (!sensors.length ||
      (waterTempF != null && temp24 != null && temp72 != null));
  return {
    score,
    stage,
    weather,
    completeObservedInputs,
    waterSource: waterDay?.sourceId,
  };
}

function thermalRead(input: ActivityScoreInput) {
  if (input.waterTempF == null || input.waterTemperatureFreshness !== "fresh") {
    return null;
  }
  // Isolate the already-audited species thermal curve. Day-level temperature
  // describes the overall read, while light ranks hours independently.
  return scoreActivity({
    ...input,
    rules: {
      ...input.rules,
      winterTemperatureMode: "measured_water",
      weights: { waterTemperature: 1, light: 0, riverBehavior: 0, weather: 0 },
    },
    temperatureTrend: "neutral_missing",
    gaugeFreshness: "missing",
    flowSignal: "unknown",
    flowBand: undefined,
    currentHydraulicValue: undefined,
  }).score;
}

function indexWeather(hours: ActivityWeatherHour[]) {
  const days = new Map<string, ActivityWeatherHour[]>();
  for (const hour of hours) {
    const day = hour.time_local.slice(0, 10);
    const values = days.get(day) ?? [];
    values.push(hour);
    days.set(day, values);
  }
  return days;
}

function auditTarget(target: Target, inputs: Inputs) {
  const { run } = target;
  const winter = run.season === "winter";
  const days = indexWeather(
    inputs.weatherByPoint[target.weather.weatherPointId] ?? [],
  );
  const rows = [];
  for (let year = FIRST_SEASON; year <= LAST_SEASON; year++) {
    const startYear = winter && run.runWindow.start < "07-01" ? year + 1 : year;
    const window = resolveActiveRunWindow(
      run,
      `${startYear}-${run.runWindow.start}`,
    );
    const begin = winter ? window.startDate : window.stagingStartDate;
    const end = winter || run.runType === "fall_entry"
      ? window.endDate
      : window.lateEndDate;
    for (let date = begin; date <= end; date = addDays(date, 1)) {
      const { score, stage, weather, completeObservedInputs, waterSource } =
        scoreInput(target, date, days, inputs);
      const slots = winter ? winterSlots(weather) : FALL_SLOTS;
      const windows = lightWindows(weather, slots);
      const edge = lightDecision(windows);
      assert(
        !edge.best ||
          (windows[0].hours >= MIN_DAYLIGHT_HOURS && !edge.sensitive),
      );
      const old = scoreActivity(score);
      const oldBlocks = old.blocks.toSorted((a, b) => b.score - a.score);
      const oldFirst = oldBlocks[0];
      const oldSecond = oldBlocks[1];
      const legacyBest = oldFirst && oldSecond &&
          oldFirst.score - oldSecond.score >= LEGACY_CLOSE_SCORE_GAP
        ? oldFirst.id
        : null;
      const oldWinnerEligible = oldFirst
        ? windows.some((candidate) => candidate.id === oldFirst.id)
        : null;
      const measuredThermalScore = winter ? thermalRead(score) : null;
      const noTempThermalScore = winter
        ? thermalRead({
          ...score,
          waterTempF: null,
          waterTemperatureFreshness: "missing",
        })
        : null;
      const staleTempThermalScore = winter
        ? thermalRead({ ...score, waterTemperatureFreshness: "stale" })
        : null;
      const coldResponseLimit = winter && measuredThermalScore != null &&
        score.waterTempF! < 35;
      const activityBest = coldResponseLimit ? null : edge.best;
      assert.equal(noTempThermalScore, null);
      assert.equal(staleTempThermalScore, null);
      if (coldResponseLimit) {
        assert(measuredThermalScore! <= 49 && activityBest == null);
      }
      const visible = weather.filter(daylight);
      const clouds = visible.flatMap((hour) =>
        hour.cloud_cover_pct == null ? [] : [hour.cloud_cover_pct]
      );
      const cloud = clouds.length
        ? clouds.reduce((a, b) => a + b, 0) / clouds.length
        : null;
      const precipitation = weather.reduce(
        (sum, hour) => sum + (hour.precipitation_in ?? 0),
        0,
      );
      rows.push({
        date,
        seasonStartYear: year,
        stage: stage.stage,
        daylightHours: visible.length,
        cloudCoverage: cloud == null
          ? "unknown"
          : cloud <= 25
          ? "clear"
          : cloud >= 75
          ? "overcast"
          : "mixed",
        wet: precipitation >= 0.10,
        weatherAvailable: score.weatherFreshness === "fresh",
        completeObservedInputs,
        waterSource,
        waterTempF: score.waterTempF,
        flowBand: score.flowBand,
        old: {
          score: old.score,
          label: old.label,
          confidence: old.confidence,
          best: legacyBest,
          bestBySortedScore: oldFirst?.id ?? null,
          winnerDaylightEligible: oldWinnerEligible,
          blocks: old.blocks.map(({ id, score }) => ({ id, score })),
        },
        candidate: {
          windows,
          lightBest: edge.best,
          rawLightWinner: edge.naive,
          reason: edge.reason,
          sensitiveToCloud: edge.sensitive,
          activityBest,
          measuredThermalScore,
          coldResponseLimit,
          withheldTemperature: {
            onlyLight: true,
            favorableLightWindow: edge.best,
            activityScore: noTempThermalScore,
          },
        },
      });
    }
  }
  return rows;
}

type ReplayRow = ReturnType<typeof auditTarget>[number];

function count(rows: ReplayRow[], predicate: (row: ReplayRow) => boolean) {
  return rows.filter(predicate).length;
}

function distribution(values: (string | null)[]) {
  const counts: Record<string, number> = {};
  for (const value of values) {
    const key = value ?? "no_edge";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function cohort(rows: ReplayRow[]) {
  return {
    days: rows.length,
    clearLightEdges: count(rows, (row) => row.candidate.lightBest != null),
    earliestEligibleWindow: count(
      rows,
      (row) =>
        row.candidate.lightBest != null &&
        row.candidate.lightBest ===
          row.candidate.windows.map((window) => window.id).sort()[0],
    ),
    nearTies: count(rows, (row) => row.candidate.reason === "near_tie"),
    unstableRawWinners: count(rows, (row) => row.candidate.sensitiveToCloud),
  };
}

function summarize(target: Target, rows: ReplayRow[]) {
  const scoped = rows.filter((row) => row.weatherAvailable);
  const compared = scoped.filter((row) =>
    row.completeObservedInputs && row.old.score != null
  );
  const legacyBoth = compared.filter((row) =>
    row.old.best != null && row.candidate.activityBest != null
  );
  const guardDays = compared.filter((row) =>
    row.flowBand === "blown_out" ||
    (target.run.season === "fall" && row.waterTempF != null &&
      row.waterTempF >= target.rules.temperature.warmF)
  );
  const measured = scoped.filter((row) =>
    row.candidate.measuredThermalScore != null
  );
  const cold = measured.filter((row) => row.candidate.coldResponseLimit);
  const coldExample = cold.find((row) => row.candidate.lightBest);
  const guardExample = guardDays.find((row) => row.candidate.activityBest);
  const disagreement = legacyBoth.find((row) =>
    row.old.best !== row.candidate.activityBest
  );
  return {
    rulesVersion: target.rules.version,
    timeSpan: [rows[0].date, rows.at(-1)!.date],
    source: {
      weatherPoint: target.weather.weatherPointId,
      gauge: target.gauge?.siteId,
      temperatureSensors: target.sensors.map((sensor) => sensor.sourceId),
    },
    expectedDays: rows.length,
    overall: cohort(scoped),
    byWeather: Object.fromEntries(
      ["clear", "overcast", "mixed", "unknown"].map((
        cloud,
      ) => [
        cloud,
        cohort(scoped.filter((row) => row.cloudCoverage === cloud)),
      ]),
    ),
    shortDay: cohort(scoped.filter((row) => row.daylightHours <= 10)),
    wet: cohort(scoped.filter((row) => row.wet)),
    dryOrTrace: cohort(scoped.filter((row) => !row.wet)),
    latestSeason: cohort(
      scoped.filter((row) => row.seasonStartYear === LAST_SEASON),
    ),
    legacyComparison: {
      scoredDays: count(scoped, (row) => row.old.score != null),
      pairedDays: compared.length,
      legacyClearEdges: count(compared, (row) => row.old.best != null),
      candidateClearEdges: count(
        compared,
        (row) => row.candidate.activityBest != null,
      ),
      bothClear: legacyBoth.length,
      matchingWinners: count(
        legacyBoth,
        (row) => row.old.best === row.candidate.activityBest,
      ),
      legacyNearTieOrTie: count(compared, (row) => row.old.best == null),
      legacySortedWinnerLackedDaylight: count(
        compared,
        (row) => row.old.winnerDaylightEligible === false,
      ),
      legacyClearWinnerLackedDaylight: count(
        compared,
        (row) =>
          row.old.best != null && row.old.winnerDaylightEligible === false,
      ),
      measuredFlowOrWarmWaterCautionDays: guardDays.length,
      clearEdgeDuringCautionDays: count(
        guardDays,
        (row) => row.candidate.activityBest != null,
      ),
      lowLegacyScoreAndClearCandidate: count(
        compared,
        (row) => row.old.score! < 40 && row.candidate.activityBest != null,
      ),
    },
    candidateWindows: distribution(
      scoped.map((row) => row.candidate.activityBest),
    ),
    ...(target.run.season === "winter"
      ? {
        winter: {
          measuredDays: measured.length,
          lightOnlyDays: scoped.length - measured.length,
          pairedTemperatureCases: measured.length,
          measuredColdDays: cold.length,
          coldDaysWithLightEdgeWhenMasked: count(cold, (row) =>
            row.candidate.lightBest != null),
          measuredDaysWithActivityEdge: count(measured, (row) =>
            row.candidate.activityBest != null),
          measuredDaysWithFavorableLightWhenMasked: count(measured, (row) =>
            row.candidate.lightBest != null),
          missingTemperatureDaysWithFavorableLight: count(scoped, (row) =>
            row.candidate.measuredThermalScore == null &&
            row.candidate.lightBest != null),
          legacyActiveOrHigherWithMissingTemperature: count(scoped, (row) =>
            row.waterTempF == null &&
            (row.old.label === "Active" || row.old.label === "Highly active")),
          waterSourceCoverage: distribution(measured.map((row) =>
            row.waterSource ?? null
          )),
        },
      }
      : {}),
    examples: { coldExample, guardExample, disagreement },
  };
}

function auditDecisionInvariants() {
  const stable = [{ id: "05-09", typical: 40, low: 30, high: 50, hours: 2 }, {
    id: "09-13",
    typical: 95,
    low: 80,
    high: 110,
    hours: 3,
  }];
  assert.equal(lightDecision(stable).best, "05-09");
  assert.equal(
    lightDecision([stable[0], { ...stable[1], typical: 55 }]).reason,
    "near_tie",
  );
  assert.equal(
    lightDecision([stable[0], { ...stable[1], low: 45 }]).reason,
    "cloud_sensitive",
  );
  assert.equal(lightDecision(stable.slice(0, 1)).reason, "insufficient_light");
  const hours = [6, 7, 8, 9, 10, 11].map((hour): ActivityWeatherHour => ({
    time_local: `2026-09-07T${String(hour).padStart(2, "0")}:00`,
    cloud_cover_pct: 30,
    precipitation_in: 0,
    shortwave_w_m2: hour < 8 ? 0 : hour * 20,
    clear_sky_shortwave_w_m2: hour < 8 ? 0 : hour * 28,
    is_day: hour < 8 ? 0 : 1,
  }));
  const original = lightWindows(hours, FALL_SLOTS);
  assert.equal(original.some((window) => window.id === "05-09"), false);
  assert.deepEqual(
    original,
    lightWindows(
      hours.map((hour) => ({ ...hour, precipitation_in: 2 })),
      FALL_SLOTS,
    ),
  );
}

async function fetchInputs(): Promise<Inputs> {
  const points = new Map(
    targets.map((target) => [target.weather.weatherPointId, target]),
  );
  const gauges = new Map(
    targets.flatMap((target) =>
      target.gauge ? [[target.gauge.siteId, target] as const] : []
    ),
  );
  const sensors = new Map(
    targets.flatMap((target) =>
      target.sensors.map((sensor) =>
        [sensor.sourceId, { sensor, river: target.river }] as const
      )
    ),
  );
  const [weatherByPoint, flowBySite, temperatureBySource] = await Promise.all([
    Promise.all(
      [...points].map(async ([id, target]) =>
        [id, await fetchWeather(target)] as const
      ),
    ),
    Promise.all([...gauges].map(async ([siteId, target]) => {
      const daily = await fetchUsgsDailyFlowBaselineObservations({
        fetchFn: fetch,
        riverId: target.river.riverId,
        siteId,
        startDate: FROM,
        endDate: THROUGH,
      });
      return [
        siteId,
        Object.fromEntries(daily.map((item) => [item.localDate, item.value])),
      ] as const;
    })),
    Promise.all(
      [...sensors].map(async ([id, { sensor, river }]) =>
        [id, await fetchTemperature(sensor, river)] as const
      ),
    ),
  ]);
  return {
    weatherByPoint: Object.fromEntries(weatherByPoint),
    flowBySite: Object.fromEntries(flowBySite),
    temperatureBySource: Object.fromEntries(temperatureBySource),
  };
}

if (Deno.args[0] === "fetch") {
  assert(Deno.args[1], "Pass a destination for the replay inputs.");
  const inputs = await fetchInputs();
  await Deno.writeTextFile(Deno.args[1], JSON.stringify(inputs));
  for (const [kind, sources] of Object.entries(inputs)) {
    console.log(
      kind,
      Object.fromEntries(
        Object.entries(sources).map((
          [id, rows],
        ) => [id, Object.keys(rows).length]),
      ),
    );
  }
}

if (Deno.args[0] === "replay") {
  assert(Deno.args[1], "Pass the saved replay inputs.");
  const inputs = JSON.parse(await Deno.readTextFile(Deno.args[1])) as Inputs;
  auditDecisionInvariants();
  const replays = Object.fromEntries(targets.map((target) => {
    const rows = auditTarget(target, inputs);
    assert(
      rows.filter((row) => row.weatherAvailable).length >= 0.97 * rows.length,
      `Insufficient weather coverage for ${target.run.runId}`,
    );
    assert(
      rows.filter((row) => row.candidate.windows.length >= 2).length >=
        0.97 * rows.length,
      `Insufficient daylight coverage for ${target.run.runId}`,
    );
    return [target.run.runId, rows];
  }));
  const report = {
    seasons: [FIRST_SEASON, LAST_SEASON],
    assumptions: {
      MIN_DAYLIGHT_HOURS,
      MIN_LIGHT_GAP,
      LIGHT_SENSITIVITY_FRACTION,
      LIGHT_SENSITIVITY_FLOOR,
      LEGACY_CLOSE_SCORE_GAP,
    },
    profiles: Object.fromEntries(
      targets.map((
        target,
      ) => [target.run.runId, summarize(target, replays[target.run.runId])]),
    ),
  };
  if (Deno.args[2]) {
    await Deno.writeTextFile(Deno.args[2], JSON.stringify(replays));
  }
  console.log(JSON.stringify(report, null, 2));
}
