import { assert, assertEquals } from "jsr:@std/assert";
import { buildSharedEngineRequestFromEnvData } from "../request/buildFromEnvData.ts";
import {
  runHowFishingReport,
  runHowFishingScoreOnly,
} from "../runHowFishingReport.ts";
import { analyzeSharedConditions } from "../analyzeSharedConditions.ts";
import {
  alertMinutesForDate,
  localFishingClock,
  remainingFreshwaterWindows,
} from "../timing/freshwaterWindows.ts";
import { parseFishingWeatherAlerts } from "../../../get-environment/fishingWeatherAlerts.ts";

const date = "2026-06-15";
const timezone = "America/Chicago";
const day = Date.parse(`${date}T05:00:00Z`);
function hourly(value: (hour: number) => number | null) {
  return Array.from({ length: 24 }, (_, hour) => {
    return {
      time_utc: new Date(day + hour * 3_600_000).toISOString(),
      value: value(hour),
    };
  });
}

function request(
  overrides: Record<string, unknown> = {},
  context: "freshwater_lake_pond" | "freshwater_river" = "freshwater_lake_pond",
) {
  const env = {
    timezone,
    forecast_daily: [{ date, sunrise_local: "05:25", sunset_local: "20:55" }],
    weather: {
      cloud_cover: 42,
      temp_7day_high: Array(21).fill(82),
      temp_7day_low: Array(21).fill(62),
      precip_7day_daily: Array(21).fill(0),
      wind_speed_unit: "mph",
    },
    hourly_air_temp_f: hourly(() => 72),
    hourly_wind_speed: hourly(() => 8),
    hourly_weather_code: hourly(() => 0),
    hourly_cloud_cover_pct: hourly(() => 42),
    hourly_pressure_mb: Array.from({ length: 48 }, (_, index) => ({
      time_utc: new Date(day + (index - 35) * 3_600_000).toISOString(),
      value: 1015,
    })),
    ...overrides,
  };
  return buildSharedEngineRequestFromEnvData(
    44.8,
    -93.6,
    date,
    timezone,
    context,
    env,
    0,
    { useCalendarDayProfileForToday: true },
  );
}

Deno.test("freshwater timing uses sunrise and sunset, keeps comparable options, then drops dawn", () => {
  const report = runHowFishingReport(request());
  const plan = report.freshwater_timing_plan!;
  const windows = remainingFreshwaterWindows(plan, 0);
  assertEquals(windows.length, 2);
  assertEquals(windows[0].start, 295); // 30 minutes before local sunrise.
  assert(windows[1].end >= 20 * 60 + 55);
  const remaining = remainingFreshwaterWindows(plan, 12 * 60);
  assertEquals(remaining, [windows[1]]);
  assertEquals(remainingFreshwaterWindows(plan, 22 * 60), []);
});

Deno.test("storms at dawn and dusk remove the corresponding window without moving the daily score", () => {
  const baseline = runHowFishingReport(request());
  for (const stormHour of [6, 20]) {
    const req = request({
      hourly_weather_code: hourly((hour) => hour === stormHour ? 95 : 0),
    });
    const report = runHowFishingReport(req);
    const plan = report.freshwater_timing_plan!;
    assertEquals(req.environment.storm_window_start_local_hour, stormHour);
    assertEquals(report.score, baseline.score);
    assertEquals(runHowFishingScoreOnly(req), report.score);
    assert(plan.storm);
    assert(
      remainingFreshwaterWindows(plan, 0).every((slot) =>
        slot.end <= (stormHour - 1) * 60 || slot.start >= (stormHour + 2) * 60
      ),
    );
  }
});

Deno.test("partial weather cannot copy a noon storm backward or recommend unknown hours", () => {
  const req = request({
    hourly_weather_code: hourly((hour) =>
      hour === 12 ? 95 : hour < 12 ? null : 0
    ),
  });
  assertEquals(req.environment.storm_window_start_local_hour, 12);
  const plan = runHowFishingReport(req).freshwater_timing_plan!;
  assert(plan.forecast_gap);
  assert(plan.slots.every((slot) => slot.start >= 14 * 60));
});

Deno.test("gusts screen exposed freshwater windows and official alerts block affected slots across midnight", () => {
  const req = request({
    hourly_wind_gust: hourly((hour) => hour >= 18 ? 42 : 12),
  });
  const plan = runHowFishingReport(req).freshwater_timing_plan!;
  assert(plan.strong_wind);
  assert(
    remainingFreshwaterWindows(plan, 0).every((slot) => slot.end <= 18 * 60),
  );
  const alerts = parseFishingWeatherAlerts({
    features: [
      {
        properties: {
          status: "Actual",
          event: "Severe Thunderstorm Warning",
          onset: "2026-06-15T03:00:00-05:00",
          ends: "2026-06-16T00:45:00-05:00",
        },
      },
      {
        properties: {
          status: "Test",
          event: "Flood Warning",
          onset: "2026-06-15T00:00:00-05:00",
          expires: "2026-06-16T00:00:00-05:00",
        },
      },
    ],
  })!;
  assertEquals(alertMinutesForDate(alerts, date, timezone), [{
    start: 180,
    end: 1440,
  }]);
  assertEquals(alertMinutesForDate(alerts, "2026-06-16", timezone), [{
    start: 0,
    end: 45,
  }]);
  assertEquals(
    remainingFreshwaterWindows(
      plan,
      0,
      alertMinutesForDate(alerts, date, timezone),
    ),
    [],
  );
  assertEquals(localFishingClock(new Date("2026-06-15T04:59:00Z"), timezone), {
    date: "2026-06-14",
    minute: 1439,
  });
});

Deno.test("unknown NWS rainfall and gaps in a measured series cannot become dry river history", () => {
  for (
    const values of [
      Array(21).fill(null),
      Array.from({ length: 21 }, (_, i) => i === 13 ? null : 0),
    ]
  ) {
    const req = request({
      weather: {
        cloud_cover: 42,
        temperature: 72,
        wind_speed: 8,
        precip_7day_daily: values,
        precip_48hr_inches: 0,
        precip_7day_inches: 0,
      },
    }, "freshwater_river");
    assertEquals(req.environment.precip_72h_in, null);
    assertEquals(req.environment.precip_7d_in, null);
    assert(
      analyzeSharedConditions(req).norm.missing_variables.includes(
        "runoff_flow_disruption",
      ),
    );
  }
});

Deno.test("both freshwater models reach the entire scale with corroborating weather", () => {
  for (const context of ["freshwater_lake_pond", "freshwater_river"] as const) {
    const make = (
      temp: number,
      rain: number,
      wind: number,
      cloud: number,
      delta: number,
    ) => {
      return request({
        weather: {
          temp_7day_high: Array(21).fill(temp + 8),
          temp_7day_low: Array(21).fill(temp - 8),
          precip_7day_daily: Array(21).fill(rain),
          wind_speed_unit: "mph",
        },
        hourly_wind_speed: hourly(() => wind),
        hourly_cloud_cover_pct: hourly(() => cloud),
        hourly_air_temp_f: hourly(() => temp),
        hourly_pressure_mb: Array.from({ length: 48 }, (_, i) => ({
          time_utc: new Date(day + (i - 35) * 3_600_000).toISOString(),
          value: 1018 + delta * Math.max(0, i - 23) / 24,
        })),
      }, context);
    };
    // Good late spring weather with a stable air temperature, an easy breeze,
    // dry history and overcast. Severe conditions combine heat, wind and rain.
    const upper = runHowFishingReport(make(74, 0, 10, 96, -3));
    const lower = runHowFishingReport(make(95, 3, 38, 15, -12));
    assert(upper.score >= 98, `${context} upper tail was ${upper.score}`);
    assertEquals(upper.band, "Prime");
    assert(lower.score <= 2, `${context} lower tail was ${lower.score}`);
    assertEquals(lower.band, "Tough");
  }
});

Deno.test("small changes around the air-temperature shock threshold stay gradual", () => {
  const req = request();
  const reports = [9.95, 10.05].map((change) =>
    runHowFishingReport({
      ...req,
      environment: {
        ...req.environment,
        prior_day_mean_air_temp_f: 72 - change,
        day_minus_2_mean_air_temp_f: 61,
      },
    })
  );
  assert(Math.abs(reports[0].score - reports[1].score) <= 2);
});

Deno.test("river snowmelt scoring changes gradually across the April and July boundaries", () => {
  const req = request({}, "freshwater_river");
  for (const [last, first] of [["03-31", "04-01"], ["06-30", "07-01"]]) {
    const env = {
      ...req.environment,
      precip_24h_in: 0.12,
      precip_72h_in: 0.6,
      precip_7d_in: 1.6,
    };
    const before = runHowFishingScoreOnly({
      ...req,
      local_date: `2026-${last}`,
      environment: env,
    });
    const after = runHowFishingScoreOnly({
      ...req,
      local_date: `2026-${first}`,
      environment: env,
    });
    assert(Math.abs(before - after) <= 3);
  }
});
