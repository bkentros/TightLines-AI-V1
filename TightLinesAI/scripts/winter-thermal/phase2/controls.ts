// Synthetic weather and timestamps for controlled comparisons, never live data.
import type { Packet, Request } from "./water.ts";
export function sample(river = true, air = 41, prior = 33): Request {
  return {
    context: river ? "freshwater_river" : "freshwater_lake_pond",
    local_date: "2025-01-16",
    latitude: 41.8292138,
    longitude: -86.2597325,
    state_code: "MI",
    region_key: "great_lakes_upper_midwest",
    local_timezone: "America/Detroit",
    data_coverage: {},
    environment: {
      daily_mean_air_temp_f: air,
      prior_day_mean_air_temp_f: prior,
      day_minus_2_mean_air_temp_f: prior,
      priorMidpoints: Array(14).fill(prior),
      daily_high_air_temp_f: air + 6,
      daily_low_air_temp_f: air - 6,
      wind_speed_mph: 7,
      cloud_cover_pct: 65,
      pressure_history_mb: Array(48).fill(1015),
      precip_24h_in: 0,
      precip_72h_in: 0,
      precip_7d_in: 0,
      sunrise_local: "08:00",
      sunset_local: "17:30",
      freshwater_timing_hours: Array.from(
        { length: 24 },
        (_, h) => ({
          minute: h * 60,
          storm: false,
          windMph: 6,
          gustMph: 9,
          cloudPct: 40,
          airTempF: h >= 12 && h <= 15 ? air + 7 : air - 3,
        }),
      ),
    },
  };
}
export function packet(tempF = 45, flowCfs = 2800): Packet {
  const station = "04101500", provider = "USGS" as const;
  return {
    targetId: "st_joseph_niles",
    binding: {
      waterId: "st_joseph_niles",
      station,
      provider,
      kind: "freshwater_river",
      latitude: 41.8292138,
      longitude: -86.2597325,
      maxDistanceKm: 2,
      flowRange: [1300, 5100],
    },
    asOf: "2025-01-16T17:00:00Z",
    readings: ["16", "15"].map((day) => ({
      station,
      provider,
      quality: "approved",
      observedAt: "2025-01-" + day + "T16:00:00Z",
      tempF,
      flowCfs,
    })),
  };
}
export function withWater(p: Packet, req = sample()) {
  req.environment.winterWater = p;
  return req;
}
