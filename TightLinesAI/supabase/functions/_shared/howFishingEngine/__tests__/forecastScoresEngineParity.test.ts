/**
 * forecast-scores calls buildSharedEngineRequestFromEnvData with the same envRecord
 * shape as get-environment / how-fishing server merge. This test locks minimal wiring.
 */
import { assertEquals, assertNotEquals } from "jsr:@std/assert";
import { buildSharedEngineRequestFromEnvData } from "../request/buildFromEnvData.ts";
import {
  runHowFishingReport,
  runHowFishingScoreOnly,
} from "../runHowFishingReport.ts";

Deno.test("forecast-scores envRecord shape: engine runs for day_offset 0 and 1", () => {
  const baseWeather = {
    temperature: 72,
    humidity: 55,
    cloud_cover: 40,
    pressure: 1012,
    wind_speed: 8,
    wind_direction: 200,
    precipitation: 0,
    gust_speed: null as number | null,
    temp_unit: "°F",
    wind_speed_unit: "mph",
    temp_7day_high: Array.from({ length: 21 }, () => 75),
    temp_7day_low: Array.from({ length: 21 }, () => 55),
    precip_7day_daily: Array.from({ length: 21 }, () => 0),
    wind_speed_10m_max_daily: Array.from({ length: 21 }, () => 12),
  };

  const envRecord: Record<string, unknown> = {
    timezone: "America/Chicago",
    tz_offset_hours: -6,
    weather: baseWeather,
    hourly_pressure_mb: [],
    hourly_air_temp_f: [],
    hourly_cloud_cover_pct: [],
    hourly_wind_speed: [],
  };

  for (const dayOffset of [0, 1] as const) {
    for (
      const context of [
        "freshwater_lake_pond",
        "freshwater_river",
        "coastal",
        "coastal_flats_estuary",
      ] as const
    ) {
      const req = buildSharedEngineRequestFromEnvData(
        41.88,
        -87.63,
        "2026-07-01",
        "America/Chicago",
        context,
        envRecord,
        dayOffset,
      );
      const score = runHowFishingScoreOnly(req);
      assertEquals(typeof score, "number");
      assertEquals(score >= 0 && score <= 100, true);
    }
  }
});

Deno.test("forecast-scores: clone baseReq + context matches full build per context", () => {
  const baseWeather = {
    temperature: 72,
    humidity: 55,
    cloud_cover: 40,
    pressure: 1012,
    wind_speed: 8,
    wind_direction: 200,
    precipitation: 0,
    gust_speed: null as number | null,
    temp_unit: "°F",
    wind_speed_unit: "mph",
    temp_7day_high: Array.from({ length: 21 }, () => 75),
    temp_7day_low: Array.from({ length: 21 }, () => 55),
    precip_7day_daily: Array.from({ length: 21 }, () => 0.1),
    wind_speed_10m_max_daily: Array.from({ length: 21 }, () => 12),
  };

  const envRecord: Record<string, unknown> = {
    timezone: "America/Chicago",
    tz_offset_hours: -6,
    weather: baseWeather,
    hourly_pressure_mb: [],
    hourly_air_temp_f: [],
    hourly_cloud_cover_pct: [],
    hourly_wind_speed: [],
  };

  const lat = 41.88;
  const lon = -87.63;
  const localDate = "2026-07-01";
  const tz = "America/Chicago";

  for (const dayOffset of [0, 1] as const) {
    const baseReq = buildSharedEngineRequestFromEnvData(
      lat,
      lon,
      localDate,
      tz,
      "freshwater_lake_pond",
      envRecord,
      dayOffset,
    );
    for (
      const context of [
        "freshwater_lake_pond",
        "freshwater_river",
        "coastal",
        "coastal_flats_estuary",
      ] as const
    ) {
      const cloned = context === "freshwater_lake_pond"
        ? baseReq
        : { ...baseReq, context };
      const full = buildSharedEngineRequestFromEnvData(
        lat,
        lon,
        localDate,
        tz,
        context,
        envRecord,
        dayOffset,
      );
      assertEquals(
        runHowFishingScoreOnly(cloned),
        runHowFishingScoreOnly(full),
      );
    }
  }
});

Deno.test("forecast-scores day 0 matches calendar-day fallback used by locked daily snapshots", () => {
  const localDate = "2026-06-15";
  const hourlyAirTempF: Array<{ time_utc: string; value: number }> = [];
  for (let h = 0; h < 24; h++) {
    const iso = new Date(
      `2026-06-15T${String(h).padStart(2, "0")}:00:00-04:00`,
    ).toISOString();
    hourlyAirTempF.push({ time_utc: iso, value: 50 + h });
  }
  const targetNoonIdx = 14 * 24 + 12;
  const hourlyPressureMb: Array<{ time_utc: string; value: number }> = [];
  for (let i = 0; i <= targetNoonIdx; i++) {
    hourlyPressureMb.push({
      time_utc: new Date(Date.UTC(2026, 5, 1, 0, 0, 0) + i * 3600 * 1000)
        .toISOString(),
      value: 1000 + i,
    });
  }

  const envRecord: Record<string, unknown> = {
    timezone: "America/Detroit",
    tz_offset_hours: -4,
    weather: {
      temperature: 47,
      humidity: 70,
      cloud_cover: 100,
      pressure: 1008,
      wind_speed: 6,
      wind_direction: 120,
      precipitation: 0,
      gust_speed: null as number | null,
      temp_unit: "°F",
      wind_speed_unit: "mph",
      pressure_48hr: Array.from({ length: 48 }, () => 1008),
      temp_7day_high: Array.from({ length: 21 }, (_, i) => 60 + i),
      temp_7day_low: Array.from({ length: 21 }, (_, i) => 40 + i),
      precip_7day_daily: Array.from({ length: 21 }, () => 0),
      wind_speed_10m_max_daily: Array.from({ length: 21 }, () => 10),
    },
    hourly_pressure_mb: hourlyPressureMb,
    hourly_air_temp_f: hourlyAirTempF,
    hourly_cloud_cover_pct: [],
    hourly_wind_speed: [],
  };

  const liveReq = buildSharedEngineRequestFromEnvData(
    44.3,
    -84.67,
    localDate,
    "America/Detroit",
    "freshwater_lake_pond",
    envRecord,
    0,
  );
  const legacyCalendarReq = buildSharedEngineRequestFromEnvData(
    44.3,
    -84.67,
    localDate,
    "America/Detroit",
    "freshwater_lake_pond",
    envRecord,
    0,
    { useCalendarDayProfileForToday: true },
  );

  assertEquals(liveReq.environment.current_air_temp_f, 47);
  assertEquals(legacyCalendarReq.environment.current_air_temp_f, 62);
  const forecastDayZeroReq = buildSharedEngineRequestFromEnvData(
    44.3,
    -84.67,
    localDate,
    "America/Detroit",
    "freshwater_lake_pond",
    envRecord,
    0,
    { useCalendarDayProfileForToday: true },
  );
  assertEquals(
    runHowFishingScoreOnly(forecastDayZeroReq),
    runHowFishingScoreOnly(legacyCalendarReq),
  );
  assertNotEquals(
    runHowFishingScoreOnly(forecastDayZeroReq),
    runHowFishingScoreOnly(liveReq),
  );
});

Deno.test("forecast-scores envRecord shape carries hourly weather risk fields", () => {
  const localDate = "2026-07-10";
  const hourlyWeatherCode = Array.from({ length: 72 }, (_, i) => ({
    time_utc: new Date(
      `2026-07-${String(9 + Math.floor(i / 24)).padStart(2, "0")}T${
        String(i % 24).padStart(2, "0")
      }:00:00-04:00`,
    ).toISOString(),
    value: i === 24 + 15 ? 95 : 0,
  }));
  const hourlyPrecipProbabilityPct = Array.from({ length: 72 }, (_, i) => ({
    time_utc: hourlyWeatherCode[i]!.time_utc,
    value: i === 24 + 15 ? 80 : 5,
  }));
  const hourlyPrecipitationIn = Array.from({ length: 72 }, (_, i) => ({
    time_utc: hourlyWeatherCode[i]!.time_utc,
    value: i === 24 + 15 ? 0.12 : 0,
  }));

  const envRecord: Record<string, unknown> = {
    timezone: "America/New_York",
    tz_offset_hours: -4,
    forecast_daily: [{ date: localDate }],
    weather: {
      temperature: 72,
      humidity: 55,
      cloud_cover: 40,
      pressure: 1012,
      wind_speed: 8,
      wind_direction: 200,
      precipitation: 0,
      gust_speed: null as number | null,
      temp_unit: "°F",
      wind_speed_unit: "mph",
      temp_7day_high: Array.from({ length: 21 }, () => 78),
      temp_7day_low: Array.from({ length: 21 }, () => 58),
      precip_7day_daily: Array.from({ length: 21 }, () => 0),
      wind_speed_10m_max_daily: Array.from({ length: 21 }, () => 12),
    },
    hourly_weather_code: hourlyWeatherCode,
    hourly_precip_probability_pct: hourlyPrecipProbabilityPct,
    hourly_precipitation_in: hourlyPrecipitationIn,
    hourly_pressure_mb: [],
    hourly_air_temp_f: [],
    hourly_cloud_cover_pct: [],
    hourly_wind_speed: [],
  };

  const req = buildSharedEngineRequestFromEnvData(
    40.7,
    -74,
    localDate,
    "America/New_York",
    "freshwater_lake_pond",
    envRecord,
    0,
    { useCalendarDayProfileForToday: true },
  );

  assertEquals(req.environment.storm_risk_later_today, true);
  assertEquals(req.environment.rain_risk_later_today, true);
  assertEquals(req.environment.storm_window_start_local_hour, 15);
  assertEquals(req.environment.max_precip_probability_pct, 80);
});

Deno.test("today and every six-day calendar score match their daylight-aware report", () => {
  const timezone = "America/Detroit";
  const dates = Array.from({ length: 7 }, (_, d) => ({
    date: `2026-03-${String(6 + d).padStart(2, "0")}`,
    sunrise_local: d < 2 ? "06:57" : "07:55",
    sunset_local: d < 2 ? "18:27" : "19:33",
  }));
  const start = Date.parse("2026-03-03T05:00:00Z");
  const hourly = (compute: (i: number) => number) =>
    Array.from({ length: 24 * 13 }, (_, i) => ({
      time_utc: new Date(start + i * 3_600_000).toISOString(),
      value: compute(i),
    }));
  const snapshot = {
    timezone,
    forecast_daily: dates,
    weather: {
      wind_speed_unit: "mph",
      temp_7day_high: Array.from({ length: 21 }, (_, i) => 51 + i / 2),
      temp_7day_low: Array.from({ length: 21 }, (_, i) => 37 + i / 2),
      precip_7day_daily: Array.from(
        { length: 21 },
        (_, i) => i === 17 ? 0.40 : 0,
      ),
    },
    hourly_pressure_mb: hourly((i) => 1011 + Math.sin(i / 24)),
    hourly_air_temp_f: hourly((i) =>
      55 + Math.sin((i % 24) / 24 * 2 * Math.PI) * 6
    ),
    hourly_cloud_cover_pct: hourly((i) => i % 24 < 12 ? 28 : 57),
    hourly_weather_code: hourly(() => 0),
    hourly_wind_speed: hourly(() => 8),
    hourly_wind_gust: hourly(() => 14),
  };

  for (const [offset, day] of dates.entries()) {
    const utcMidnight = Date.parse(`${day.date}T00:00:00Z`);
    const nearby = (points: ReturnType<typeof hourly>) =>
      points.filter((point) =>
        Date.parse(point.time_utc) >= utcMidnight - 24 * 3600_000 &&
        Date.parse(point.time_utc) < utcMidnight + 48 * 3600_000
      );
    const calendarSnapshot = {
      ...snapshot,
      hourly_air_temp_f: nearby(snapshot.hourly_air_temp_f),
      hourly_cloud_cover_pct: nearby(snapshot.hourly_cloud_cover_pct),
      hourly_weather_code: nearby(snapshot.hourly_weather_code),
      hourly_wind_speed: nearby(snapshot.hourly_wind_speed),
    };

    for (
      const context of ["freshwater_lake_pond", "freshwater_river"] as const
    ) {
      const chipRequest = buildSharedEngineRequestFromEnvData(
        42.33,
        -83.04,
        day.date,
        timezone,
        context,
        calendarSnapshot,
        offset,
        {
          useCalendarDayProfileForToday: offset === 0,
          includeFreshwaterTiming: false,
        },
      );
      const reportRequest = buildSharedEngineRequestFromEnvData(
        42.33,
        -83.04,
        day.date,
        timezone,
        context,
        snapshot,
        offset,
        { useCalendarDayProfileForToday: offset === 0 },
      );
      const report = runHowFishingReport(reportRequest);
      assertEquals(runHowFishingScoreOnly(chipRequest), report.score);
      assertEquals(report.location.local_date, day.date);
      assertEquals(reportRequest.environment.sunrise_local, day.sunrise_local);
      assertEquals(report.freshwater_timing_plan?.daylight_available, true);
    }
  }
});
