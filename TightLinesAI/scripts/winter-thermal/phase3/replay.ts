import { buildSharedEngineRequestFromEnvData as build } from "../../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts";
import {
  runHowFishingReport,
  runHowFishingScoreOnly,
} from "../../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
import { getValidSpeciesForState } from "../../../supabase/functions/_shared/recommenderEngine/config/stateSpeciesGating.ts";
import { runDailyPicksSurface } from "../../../supabase/functions/_shared/recommenderEngine/dailyPicks/runDailyPicksSurface.ts";
import { DailyPicksSeasonalRowMissingError } from "../../../supabase/functions/_shared/recommenderEngine/dailyPicks/resolveDailyPicksSeasonalRow.ts";

const held = Deno.args.includes("--held");
const sites = held
  ? [
    ["Croton", "MI", 43.44, -85.66],
    ["Grand Rapids", "MI", 42.96, -85.67],
    ["Milwaukee", "WI", 43.04, -87.91],
    ["Saint Paul", "MN", 44.95, -93.09],
  ] as const
  : [
    ["Traverse City", "MI", 44.76, -85.62],
    ["Duluth", "MN", 46.78, -92.10],
    ["Burlington", "VT", 44.48, -73.21],
    ["Des Moines", "IA", 41.59, -93.62],
    ["Boulder", "CO", 40.01, -105.27],
    ["Spokane", "WA", 47.66, -117.43],
    ["Anchorage", "AK", 61.22, -149.90],
    ["Dillon", "CO", 39.62, -106.05],
    ["Lincoln", "NE", 40.81, -96.70],
  ] as const;
type Archive = {
  timezone: string;
  elevation: number;
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    sunrise: string[];
    sunset: string[];
  };
  hourly: Record<string, number[]>;
};
// Frozen, unit-normalized Open-Meteo archives from the original audit.
const input = await Deno.open(
  new URL(held ? "./hold.gz" : "../weather.json.gz", import.meta.url),
);
const winters: Archive[][] = await new Response(
  input.readable.pipeThrough(new DecompressionStream("gzip")),
).json();
const rows = [];
for (const all of winters) {
  if (all.length !== sites.length) throw Error("Incomplete archive");
  for (const [j, x] of all.entries()) {
    const [site, state_code, latitude, longitude] = sites[j];
    const d = x.daily, h = x.hourly;
    const zone = new Intl.DateTimeFormat("en-US", {
      timeZone: x.timezone,
      timeZoneName: "longOffset",
    });
    for (let i = 14; i < d.time.length; i++) {
      const date = d.time[i], month = Number(date.slice(5, 7));
      // Keep the original replay's noon offset and 24 local slots, including DST dates.
      const offset = Number(
        zone.formatToParts(new Date(date + "T12:00Z")).find((p) =>
          p.type === "timeZoneName"
        )!.value.slice(3, 6),
      );
      const series = (key: string, history = 0) =>
        h[key].slice(i * 24 - history, i * 24 + 24).map((value, k) => ({
          time_utc: new Date(
            Date.parse(date + "T00:00:00Z") + (k - history - offset) * 3600000,
          ).toISOString(),
          value,
        }));
      const daily = (v: number[]) => v.slice(i - 14, i + 1);
      const high = daily(d.temperature_2m_max),
        low = daily(d.temperature_2m_min);
      const env = {
        timezone: x.timezone,
        altitude_ft: Deno.args.includes("--no-elevation")
          ? undefined
          : x.elevation * 3.28084,
        weather: {
          temp_7day_high: high,
          temp_7day_low: low,
          precip_7day_daily: daily(d.precipitation_sum),
          wind_speed_unit: "mph",
        },
        forecast_daily: [{
          date,
          sunrise_local: d.sunrise[i].slice(-5),
          sunset_local: d.sunset[i].slice(-5),
        }],
        hourly_air_temp_f: series("temperature_2m"),
        hourly_pressure_mb: series("pressure_msl", 60),
        hourly_cloud_cover_pct: series("cloud_cover"),
        hourly_wind_speed: series("wind_speed_10m"),
        hourly_precipitation_in: series("precipitation"),
      };
      const base = build(
        latitude,
        longitude,
        date,
        x.timezone,
        "freshwater_lake_pond",
        env,
        0,
        { useCalendarDayProfileForToday: true },
      );
      const environment = base.environment;
      for (
        const context of ["freshwater_lake_pond", "freshwater_river"] as const
      ) {
        const req = { ...base, context, environment };
        const r = runHowFishingReport(req);
        if (
          r.score !== runHowFishingScoreOnly(req) || !Number.isFinite(r.score)
        ) throw Error("score parity");
        const picks: Record<string, string[]> = {};
        for (
          const { species } of getValidSpeciesForState(state_code, context)
        ) {
          if (
            !["largemouth_bass", "smallmouth_bass", "pike_musky", "river_trout"]
              .includes(species)
          ) continue;
          const location = {
            latitude,
            longitude,
            state_code,
            region_key: req.region_key,
            month,
            local_date: date,
            local_timezone: x.timezone,
          };
          try {
            const p = runDailyPicksSurface({
              location,
              species,
              context,
              water_clarity: "stained",
              recommendation_goal: "all_purpose",
              env_data: {
                ...environment,
                hourly_wind_speed: env.hourly_wind_speed,
                weather: { wind_speed_unit: "mph" },
              },
            }, {
              seed: [site, date, context, species].join("|"),
              variant: "A",
            });
            const ids = Object.values(p.picks).map((v) => v.id);
            if (new Set(ids).size !== 4 || ids.some((id) => !id)) {
              throw Error("incomplete picks");
            }
            picks[species] = [p.scenario_summary.activity_level, ...ids];
          } catch (error) {
            if (
              !(error instanceof DailyPicksSeasonalRowMissingError)
            ) throw error;
            picks[species] = ["missing", error.message];
          }
        }
        rows.push({
          site,
          date,
          region: req.region_key,
          context: context.slice(11),
          high: high[14],
          mean: environment.daily_mean_air_temp_f,
          prior7high: Math.max(...high.slice(7, 14)),
          score: r.score,
          band: r.band,
          thermal: r.condition_context?.temperature_band,
          picks,
        });
      }
    }
    console.error(d.time[14], site, rows.length);
  }
}
if (rows.length !== (held ? 720 : 4896)) throw Error("Incomplete replay");
console.log(JSON.stringify(rows));
