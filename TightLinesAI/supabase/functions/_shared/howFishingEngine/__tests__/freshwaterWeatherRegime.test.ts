import { assert, assertEquals } from "jsr:@std/assert";
import type { SharedEngineRequest } from "../contracts/input.ts";
import { buildSharedNormalizedOutput } from "../normalize/buildNormalized.ts";
import {
  buildFreshwaterTimingPlan,
  freshwaterWindowReason,
  remainingFreshwaterWindows,
} from "../timing/freshwaterWindows.ts";
import {
  freshwaterDailyTimingSupport,
  freshwaterWeatherRegime,
} from "../timing/freshwaterWeatherRegime.ts";

const winter: SharedEngineRequest = {
  latitude: 45,
  longitude: -93,
  state_code: "MN",
  local_timezone: "America/Chicago",
  context: "freshwater_lake_pond",
  local_date: "2025-02-15",
  region_key: "great_lakes_upper_midwest",
  environment: {
    daily_mean_air_temp_f: 43,
    daily_low_air_temp_f: 33,
    daily_high_air_temp_f: 53,
    prior_day_mean_air_temp_f: 39,
    day_minus_2_mean_air_temp_f: 37,
    sunrise_local: "07:21",
    sunset_local: "17:39",
    cloud_cover_pct: 20,
    freshwater_timing_hours: Array.from({ length: 24 }, (_, hour) => ({
      minute: hour * 60,
      storm: false,
      windMph: 6,
      cloudPct: 20,
      airTempF: 43 + 10 * Math.sin((hour - 8) / 24 * 2 * Math.PI),
    })),
  },
  data_coverage: {},
};

function evaluate(req: SharedEngineRequest) {
  const regime = freshwaterWeatherRegime(req);
  const plan = buildFreshwaterTimingPlan(req.environment, regime);
  const windows = remainingFreshwaterWindows(plan, 0);
  return { regime, plan, windows, reason: freshwaterWindowReason(windows) };
}

Deno.test("cold stable northern weather favors sustained afternoon warmth under the same sky", () => {
  const read = evaluate(winter);
  assert(read.regime.warmth > read.regime.light);
  assertEquals(read.reason, "warmer_air");
  assert(read.windows.every((window) => window.start >= 12 * 60));
});

Deno.test("mild Florida winter lets light matter, without a calendar switch to afternoon warmth", () => {
  const local = evaluate({
    ...winter,
    region_key: "florida",
    environment: {
      ...winter.environment,
      daily_mean_air_temp_f: 70,
      prior_day_mean_air_temp_f: 68,
      day_minus_2_mean_air_temp_f: 69,
      daily_low_air_temp_f: 64,
      daily_high_air_temp_f: 76,
      sunrise_local: "07:02",
      sunset_local: "18:22",
      freshwater_timing_hours: winter.environment.freshwater_timing_hours!.map((
        hour,
      ) => ({
        ...hour,
        airTempF: 70 + 0.6 * ((hour.airTempF ?? 43) - 43),
      })),
    },
  });
  assert(local.regime.light > 4 * local.regime.warmth);
  assertEquals(local.reason, "low_light");
  assertEquals(local.windows.length, 2);
});

Deno.test("persistent hard cold and a single warm forecast hour give a weaker winter signal", () => {
  const cold = evaluate({
    ...winter,
    environment: {
      ...winter.environment,
      daily_mean_air_temp_f: 22,
      prior_day_mean_air_temp_f: 17,
      day_minus_2_mean_air_temp_f: 14,
      daily_low_air_temp_f: 10,
      daily_high_air_temp_f: 34,
      freshwater_timing_hours: winter.environment.freshwater_timing_hours!.map((
        hour,
      ) => ({
        ...hour,
        airTempF: hour.minute === 14 * 60 ? 34 : 21,
      })),
    },
  });
  assert(cold.regime.warmth < 0.4 * evaluate(winter).regime.warmth);
  assertEquals(cold.windows.length, 0);
});

Deno.test("heat stimulus makes a genuinely cooler cloudy afternoon competitive", () => {
  const hot = evaluate({
    ...winter,
    region_key: "florida",
    local_date: "2025-08-15",
    environment: {
      ...winter.environment,
      daily_mean_air_temp_f: 90,
      prior_day_mean_air_temp_f: 91,
      day_minus_2_mean_air_temp_f: 90,
      daily_low_air_temp_f: 76,
      daily_high_air_temp_f: 99,
      sunrise_local: "07:02",
      sunset_local: "20:12",
      freshwater_timing_hours: winter.environment.freshwater_timing_hours!.map((
        hour,
      ) => ({
        ...hour,
        cloudPct: 80,
        airTempF: hour.minute >= 14 * 60 && hour.minute < 17 * 60 ? 78 : 92,
      })),
    },
  });
  assert(hot.regime.heat > 0.50);
  assert(
    hot.windows.some((window) =>
      window.start < 16 * 60 && window.end > 15 * 60
    ),
  );
});

Deno.test("cloud influence fades in both scoring directions in cold air", () => {
  const light = (req: SharedEngineRequest, cloud: number) =>
    buildSharedNormalizedOutput({
      ...req,
      environment: { ...req.environment, cloud_cover_pct: cloud },
    })
      .normalized.light_cloud_condition!.score;
  const mild = {
    ...winter,
    environment: {
      ...winter.environment,
      daily_mean_air_temp_f: 69,
      daily_low_air_temp_f: 61,
      daily_high_air_temp_f: 77,
      prior_day_mean_air_temp_f: 68,
      day_minus_2_mean_air_temp_f: 68,
    },
  };
  assert(light(winter, 100) < light(mild, 100) * 0.72);
  assert(Math.abs(light(winter, 0)) < Math.abs(light(mild, 0)) * 0.72);
  assert(freshwaterDailyTimingSupport(winter) >= 0);
  assert(freshwaterDailyTimingSupport(mild) <= 2);
});

Deno.test("high-latitude daylight spanning midnight retains local evening and early daylight", () => {
  const read = evaluate({
    ...winter,
    region_key: "alaska",
    local_date: "2025-06-20",
    environment: {
      ...winter.environment,
      sunrise_local: "02:52",
      sunset_local: "00:41",
    },
  });
  assert(read.plan.daylight_available);
  assertEquals(read.plan.slots[0].start, 0);
  assertEquals(read.plan.slots.at(-1)?.end, 1440);
  assert(read.plan.slots.every((slot) => slot.end <= 71 || slot.start >= 142));
});

Deno.test("a small quality change shifts an hour boundary by minutes, and a weather gap stays excluded", () => {
  const read = (delta: number) =>
    remainingFreshwaterWindows({
      storm: true,
      strong_wind: false,
      daylight_available: true,
      forecast_gap: false,
      slots: [
        { start: 420, end: 480, quality: 0.2 },
        { start: 480, end: 540, quality: 0.45 + delta },
        { start: 540, end: 600, quality: 0.7 },
        { start: 660, end: 720, quality: 0.63 },
      ],
    }, 0);
  const before = read(-0.02);
  const after = read(0.02);
  assert(before[0].start > after[0].start);
  assert(before[0].start - after[0].start < 15);
  assert(after.every((window) => window.end <= 600 || window.start >= 660));
});
