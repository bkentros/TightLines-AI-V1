import {
  CANONICAL_REGION_KEYS,
  type RegionKey,
} from "../../supabase/functions/_shared/howFishingEngine/contracts/region.ts";
import type { SharedEngineRequest } from "../../supabase/functions/_shared/howFishingEngine/contracts/input.ts";
import {
  buildFreshwaterTimingPlan,
  type FreshwaterTimingSlot,
  freshwaterWindowReason,
  remainingFreshwaterWindows,
} from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows.ts";
import { freshwaterWeatherRegime } from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";

const latitude: Record<RegionKey, number> = {
  northeast: 44,
  southeast_atlantic: 34,
  florida: 27,
  gulf_coast: 30,
  great_lakes_upper_midwest: 46,
  midwest_interior: 40,
  south_central: 35,
  mountain_west: 43,
  southwest_desert: 35,
  southwest_high_desert: 37,
  pacific_northwest: 47,
  southern_california: 34,
  mountain_alpine: 40,
  northern_california: 39,
  appalachian: 38,
  inland_northwest: 46,
  alaska: 65,
  hawaii: 21,
};
const profiles = [
  { name: "hard_cold", low: 8, high: 27, prior: 13, older: 11, cloud: 25 },
  { name: "cold_warming", low: 32, high: 53, prior: 37, older: 34, cloud: 20 },
  { name: "cold_overcast", low: 34, high: 52, prior: 42, older: 43, cloud: 98 },
  { name: "mixed_cooling", low: 45, high: 65, prior: 55, older: 59, cloud: 40 },
  { name: "mild_clear", low: 58, high: 77, prior: 66, older: 65, cloud: 18 },
  {
    name: "mild_overcast",
    low: 60,
    high: 72,
    prior: 64,
    older: 65,
    cloud: 100,
  },
  {
    name: "sustained_heat",
    low: 76,
    high: 101,
    prior: 90,
    older: 91,
    cloud: 20,
  },
  {
    name: "hot_afternoon_cooldown",
    low: 74,
    high: 98,
    prior: 92,
    older: 92,
    cloud: 80,
  },
] as const;

const utcStart = Date.UTC(2025, 0, 1);
const dayMs = 86400_000;
const dateAt = (offset: number) =>
  new Date(utcStart + offset * dayMs).toISOString().slice(0, 10);
function clock(minute: number): string {
  const wrapped = (Math.round(minute) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${
    String(wrapped % 60).padStart(2, "0")
  }`;
}

function evaluate(req: SharedEngineRequest) {
  const plan = buildFreshwaterTimingPlan(
    req.environment,
    freshwaterWeatherRegime(req),
  );
  return { plan, windows: remainingFreshwaterWindows(plan, 0) };
}

function overlap(
  a: FreshwaterTimingSlot[],
  b: FreshwaterTimingSlot[],
): boolean {
  return a.some((x) => b.some((y) => x.start < y.end && y.start < x.end));
}

let covered = 0;
let weatherTests = 0;
let calendarTests = 0;
let maxCalendarSlotChange = 0;
let maxWeatherSlotChange = 0;
let disjointOnCalendarDate = 0;
let disjointOnSmallWeatherChange = 0;
let zeroLengthOrOverlaps = 0;
let hazardousWindows = 0;
let solarMidnight = 0;
const weatherByProfile = Object.fromEntries(profiles.map((profile) => [
  profile.name,
  { cases: 0, noWindow: 0, warmth: 0, cooling: 0, light: 0, mixed: 0 },
]));

for (const region of CANONICAL_REGION_KEYS) {
  const lat = latitude[region];
  for (let day = 0; day < 365; day++) {
    // Synthetic daylight geometry gives seasonal variation and midnight
    // crossings while keeping the test independent of a provider.
    const declination = -23.44 * Math.cos((day + 10) / 365 * 2 * Math.PI);
    const radians = (degrees: number) => degrees * Math.PI / 180;
    const upper = -Math.tan(radians(lat)) * Math.tan(radians(declination));
    const daylight = Math.acos(Math.max(-1, Math.min(1, upper))) * 1440 /
      Math.PI;
    const solarNoon = region === "alaska" ? 840 : 775;
    const sunrise = clock(solarNoon - daylight / 2);
    const sunset = clock(solarNoon + daylight / 2);
    for (const profile of profiles) {
      for (
        const context of ["freshwater_lake_pond", "freshwater_river"] as const
      ) {
        const mean = (profile.high + profile.low) / 2;
        const req: SharedEngineRequest = {
          latitude: lat,
          longitude: -100,
          state_code: null,
          region_key: region,
          context,
          local_date: dateAt(day),
          local_timezone: "UTC",
          data_coverage: {},
          environment: {
            daily_mean_air_temp_f: mean,
            daily_low_air_temp_f: profile.low,
            daily_high_air_temp_f: profile.high,
            prior_day_mean_air_temp_f: profile.prior,
            day_minus_2_mean_air_temp_f: profile.older,
            cloud_cover_pct: profile.cloud,
            sunrise_local: sunrise,
            sunset_local: sunset,
            freshwater_timing_hours: Array.from({ length: 24 }, (_, hour) => {
              const scalar = Math.sin((hour - 8) / 24 * 2 * Math.PI);
              const cooling = profile.name === "hot_afternoon_cooldown" &&
                hour >= 14 && hour < 17;
              return {
                minute: hour * 60,
                airTempF: cooling ? 78 : mean + scalar * (profile.high - mean),
                cloudPct: profile.cloud,
                storm: false,
                windMph: 8,
              };
            }),
          },
        };
        const base = evaluate(req);
        const nextDate = evaluate({ ...req, local_date: dateAt(day + 1) });
        const e = req.environment;
        const tinyChange = evaluate({
          ...req,
          environment: {
            ...e,
            daily_mean_air_temp_f: mean + 0.1,
            daily_low_air_temp_f: profile.low + 0.1,
            daily_high_air_temp_f: profile.high + 0.1,
            prior_day_mean_air_temp_f: profile.prior + 0.1,
            cloud_cover_pct: Math.min(100, profile.cloud + 0.2),
            freshwater_timing_hours: e.freshwater_timing_hours!.map((hour) => ({
              ...hour,
              airTempF: hour.airTempF! + 0.1,
              cloudPct: Math.min(100, hour.cloudPct! + 0.2),
            })),
          },
        });
        covered++;
        calendarTests++;
        weatherTests++;
        if (sunset < sunrise) solarMidnight++;
        for (const [i, slot] of base.plan.slots.entries()) {
          maxCalendarSlotChange = Math.max(
            maxCalendarSlotChange,
            Math.abs(slot.quality - nextDate.plan.slots[i].quality),
          );
          maxWeatherSlotChange = Math.max(
            maxWeatherSlotChange,
            Math.abs(slot.quality - tinyChange.plan.slots[i].quality),
          );
        }
        if (
          base.windows.length && nextDate.windows.length &&
          !overlap(base.windows, nextDate.windows)
        ) {
          disjointOnCalendarDate++;
        }
        if (
          base.windows.length && tinyChange.windows.length &&
          !overlap(base.windows, tinyChange.windows)
        ) {
          disjointOnSmallWeatherChange++;
        }
        const counts = weatherByProfile[profile.name];
        counts.cases++;
        const reason = freshwaterWindowReason(base.windows);
        if (reason === "warmer_air") counts.warmth++;
        else if (reason === "cooler_air") counts.cooling++;
        else if (reason === "low_light") counts.light++;
        else if (reason === "mixed") counts.mixed++;
        else counts.noWindow++;
        if (
          base.windows.some((slot, i) =>
            slot.start < 0 || slot.end > 1440 || slot.end <= slot.start ||
            (i > 0 && base.windows[i - 1].end > slot.start)
          )
        ) zeroLengthOrOverlaps++;
        const masked = remainingFreshwaterWindows(base.plan, 0, [{
          start: 690,
          end: 890,
        }]);
        if (masked.some((slot) => slot.start < 890 && slot.end > 690)) {
          hazardousWindows++;
        }
      }
    }
  }
}

const result = {
  regions: CANONICAL_REGION_KEYS.length,
  days: 365,
  profiles: profiles.length,
  contexts: 2,
  cases: covered,
  calendarTests,
  weatherTests,
  midnightDaylightCases: solarMidnight,
  maxCalendarSlotChange: Number(maxCalendarSlotChange.toFixed(6)),
  maxWeatherSlotChange: Number(maxWeatherSlotChange.toFixed(6)),
  disjointOnCalendarDate,
  disjointOnSmallWeatherChange,
  zeroLengthOrOverlaps,
  hazardousWindows,
  weatherByProfile,
};
console.log(JSON.stringify(result, null, 2));
if (
  zeroLengthOrOverlaps || hazardousWindows || !solarMidnight ||
  disjointOnCalendarDate || disjointOnSmallWeatherChange ||
  maxCalendarSlotChange > 0.06 || maxWeatherSlotChange > 0.06
) throw new Error("Seasonal timing continuity or weather screening regressed");
