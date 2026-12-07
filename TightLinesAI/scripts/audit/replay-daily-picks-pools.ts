import { analyzeSharedConditions } from "../../supabase/functions/_shared/howFishingEngine/analyzeSharedConditions.ts";
import { buildSharedEngineRequestFromEnvData } from "../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts";
import { localFishingClock } from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows.ts";
import { materializeForecastEnvForDate } from "../../lib/forecastSnapshot.ts";
import type { RecommenderRequest } from "../../supabase/functions/_shared/recommenderEngine/contracts/input.ts";
import { runDailyPicksSurface } from "../../supabase/functions/_shared/recommenderEngine/dailyPicks/runDailyPicksSurface.ts";
import { LARGEMOUTH_BASS_SEASONAL_ROWS_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/seasonal/generated/largemouth_bass.ts";
import { SMALLMOUTH_BASS_SEASONAL_ROWS_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/seasonal/generated/smallmouth_bass.ts";
import { NORTHERN_PIKE_SEASONAL_ROWS_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/seasonal/generated/northern_pike.ts";
import { TROUT_SEASONAL_ROWS_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/seasonal/generated/trout.ts";
import { FLY_ARCHETYPES_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/candidates/flies.ts";
import { LURE_ARCHETYPES_V4 } from "../../supabase/functions/_shared/recommenderEngine/v4/candidates/lures.ts";
import type { SeasonalRowV4 } from "../../supabase/functions/_shared/recommenderEngine/v4/contracts.ts";

// Reuse immutable Intl formatters in both versions so the full-year replay
// does not spend most of its time constructing duplicate formatters in the baseline.
const formatters = new Map<string, Intl.DateTimeFormat>();
Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
  construct(target, args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
    const key = JSON.stringify(args);
    let formatter = formatters.get(key);
    if (!formatter) {
      formatter = new target(...args);
      formatters.set(key, formatter);
    }
    return formatter;
  },
});

// Run from TightLinesAI with --allow-read and the absolute path to a baseline
// checkout's supabase/functions/_shared directory. Write JSON to stdout.
const [baselinePath, capturePath, seedArg = "6"] = Deno.args;
if (!baselinePath?.startsWith("/") || !capturePath) {
  throw new Error("Provide a baseline _shared path and archived weather gzip");
}
const baseline = (await import(
  new URL(
    `file://${baselinePath}/recommenderEngine/dailyPicks/runDailyPicksSurface.ts`,
  ).href
)).runDailyPicksSurface as typeof runDailyPicksSurface;
const seeds = Number(seedArg);
if (!Number.isInteger(seeds) || seeds < 1) {
  throw new Error("Use a positive seed count");
}

type Site = {
  name: string;
  latitude: number;
  longitude: number;
  data: {
    timezone: string;
    utc_offset_seconds: number;
    hourly: Record<string, number[]>;
    daily: Record<string, number[]>;
  };
};

const archive = await Deno.readFile(capturePath);
const capture = JSON.parse(
  await new Response(
    new Blob([archive]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).text(),
) as { targetYear: number; sites: Site[] };

const contexts = ["freshwater_lake_pond", "freshwater_river"] as const;
type WeatherEntry = {
  site: string;
  req: ReturnType<typeof buildSharedEngineRequestFromEnvData>;
  env: NonNullable<ReturnType<typeof materializeForecastEnvForDate>>;
};
const monthly = new Map<string, WeatherEntry>();
const routed: WeatherEntry[] = [];
function solar(ts: number, timezone: string): string | null {
  if (!Number.isFinite(ts)) return null;
  const { minute } = localFishingClock(new Date(ts * 1000), timezone);
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${
    String(minute % 60).padStart(2, "0")
  }`;
}

for (const site of capture.sites) {
  const { data: { timezone, daily, hourly, utc_offset_seconds: offset } } =
    site;
  const dates = daily.time.map((unix) =>
    new Date((unix + offset) * 1000).toISOString().slice(0, 10)
  );
  const byDay = new Map<string, number[]>();
  for (let i = 0; i < hourly.time.length; i++) {
    const date =
      localFishingClock(new Date(hourly.time[i] * 1000), timezone).date;
    const indices = byDay.get(date) ?? [];
    indices.push(i);
    byDay.set(date, indices);
  }
  for (let index = 14; index < dates.length; index++) {
    const date = dates[index];
    if (!date.startsWith(String(capture.targetYear))) continue;
    if (!["01", "05", "15", "25"].includes(date.slice(8))) continue;
    const start = Math.max(0, (index - 3) * 24);
    const end = Math.min(hourly.time.length, (index + 3) * 24);
    const pressureIndices = Array.from(
      { length: end - start },
      (_, i) => start + i,
    );
    const series = (key: string, divisor = 1) =>
      (key === "pressure_msl" ? pressureIndices : byDay.get(date) ?? [])
        .flatMap((i) => {
          const value = hourly[key]?.[i];
          return Number.isFinite(value)
            ? [{
              time_utc: new Date(hourly.time[i] * 1000).toISOString(),
              value: value / divisor,
            }]
            : [];
        });
    const full = {
      timezone,
      weather: {
        temp_7day_high: daily.temperature_2m_max.slice(index - 14, index + 1),
        temp_7day_low: daily.temperature_2m_min.slice(index - 14, index + 1),
        precip_7day_daily: daily.precipitation_sum.slice(index - 14, index + 1)
          .map((mm) => mm == null ? null : mm / 25.4),
        wind_speed_unit: "mph",
      },
      forecast_daily: [{
        date,
        sunrise_local: solar(daily.sunrise[index], timezone),
        sunset_local: solar(daily.sunset[index], timezone),
      }],
      hourly_pressure_mb: series("pressure_msl"),
      hourly_air_temp_f: series("temperature_2m"),
      hourly_cloud_cover_pct: series("cloud_cover"),
      hourly_wind_speed: series("wind_speed_10m"),
      hourly_wind_gust: series("wind_gusts_10m"),
      hourly_weather_code: series("weather_code"),
      hourly_precipitation_in: series("precipitation", 25.4),
    };
    const env = materializeForecastEnvForDate(full, date)!;
    for (const context of contexts) {
      const req = buildSharedEngineRequestFromEnvData(
        site.latitude,
        site.longitude,
        date,
        timezone,
        context,
        env,
        0,
        {
          useCalendarDayProfileForToday: true,
        },
      );
      const entry = { req, env, site: site.name };
      monthly.set([site.name, date.slice(5), context].join("|"), entry);
      routed.push(entry);
    }
  }
}

const referenceSite: Record<string, string> = {
  alaska: "Alaska",
  appalachian: "Appalachia",
  florida: "Okeechobee",
  great_lakes_upper_midwest: "Minnesota",
  gulf_coast: "Gulf Texas",
  hawaii: "Hawaii",
  inland_northwest: "Columbia",
  midwest_interior: "South Dakota",
  mountain_alpine: "Rockies",
  mountain_west: "Rockies",
  northeast: "Maine",
  northern_california: "California Delta",
  pacific_northwest: "Columbia",
  south_central: "Ozarks",
  southeast_atlantic: "Tennessee Valley",
  southern_california: "California Delta",
  southwest_desert: "Lake Mead",
  southwest_high_desert: "Rockies",
};
const rows = [
  ...LARGEMOUTH_BASS_SEASONAL_ROWS_V4,
  ...SMALLMOUTH_BASS_SEASONAL_ROWS_V4,
  ...NORTHERN_PIKE_SEASONAL_ROWS_V4,
  ...TROUT_SEASONAL_ROWS_V4,
];
const rowKey = (
  species: string,
  region: string,
  month: number,
  water: string,
) => [species, region, month, water].join("|");
const indexed = new Map(
  rows.map((
    row,
  ) => [rowKey(row.species, row.region_key, row.month, row.water_type), row]),
);
const speciesKeys = {
  largemouth_bass: "largemouth_bass",
  smallmouth_bass: "smallmouth_bass",
  northern_pike: "pike_musky",
  trout: "river_trout",
} as const;
const profiles = new Map(
  [...LURE_ARCHETYPES_V4, ...FLY_ARCHETYPES_V4].map((
    profile,
  ) => [String(profile.id), profile]),
);
const [baselineLures, baselineFlies] = await Promise.all(
  ["lures", "flies"].map((side) =>
    import(
      new URL(
        `file://${baselinePath}/recommenderEngine/v4/candidates/${side}.ts`,
      ).href
    )
  ),
);
const baselineProfiles = new Map<string, (typeof LURE_ARCHETYPES_V4)[number]>(
  [...baselineLures.LURE_ARCHETYPES_V4, ...baselineFlies.FLY_ARCHETYPES_V4]
    .map((profile) => [profile.id, profile]),
);
const murkyTroutMovingLures = new Set([
  "inline_spinner",
  "casting_spoon",
  "blade_bait",
]);
const claritySettings = ["clear", "stained", "dirty"] as const;
const goalSettings = ["all_purpose", "big_fish"] as const;
type Version = "before" | "after";
type Pick = ReturnType<typeof runDailyPicksSurface>["picks"]["fly_of_the_day"];
type Plan = ReturnType<typeof runDailyPicksSurface>;
const versions = { before: baseline, after: runDailyPicksSurface };
const versionKeys = ["before", "after"] as const;
const gears = ["lure", "fly"] as const;

function newStats() {
  return {
    pairs: 0,
    plans: 0,
    errors: 0,
    duplicates: 0,
    compatibilityErrors: 0,
    repeatedIds: 0,
    repeatedLures: 0,
    repeatedFlies: 0,
    cleanChangeups: 0,
    samePresentationPairs: 0,
    sameFamilyPairs: 0,
    coldCount: 0,
    coldControlled: 0,
    coldUpperOrSurface: 0,
    hotPikeCount: 0,
    hotPikeSurface: 0,
    minLurePool: Infinity,
    minFlyPool: Infinity,
    narrowPlans: 0,
    oneChoiceLeadLure: 0,
    oneChoiceLeadFly: 0,
    leadGoalFits: 0,
    leads: 0,
    pbLeads: 0,
    pbGoalFits: 0,
    pbSizeGuided: 0,
    murkyTroutLureLeads: 0,
    murkyTroutLureFits: 0,
    murkyTroutMovingLures: 0,
    actionLeads: 0,
    actionGoalFits: 0,
    actionUpside: 0,
    actionClarityFits: 0,
    leadClarityFits: 0,
    surface: 0,
    mostCommon: {} as Record<string, Record<string, number>>,
  };
}
type Stats = ReturnType<typeof newStats>;
const summary = { before: newStats(), after: newStats() };
const bySpecies: Record<Version, Record<string, Stats>> = {
  before: {},
  after: {},
};
const byCell: Record<Version, Record<string, Stats>> = {
  before: {},
  after: {},
};
const examples: string[] = [];
const probes: Record<
  Version,
  Record<
    string,
    {
      count: number;
      leadChanged: number;
      surfaceChanged: number;
      controlFrom: number;
      controlTo: number;
      windFitFrom: number;
      windFitTo: number;
      errors: number;
    }
  >
> = { before: {}, after: {} };
const historical = { before: newStats(), after: newStats() };
const historicalRegions = new Set<string>();
const stress = { before: newStats(), after: newStats() };
const dailyRotation = {
  before: { comparisons: 0, leadRepeats: 0, longestStreak: 0 },
  after: { comparisons: 0, leadRepeats: 0, longestStreak: 0 },
};
const selectedBySlot = {
  before: new Map<string, Set<string>>(),
  after: new Map<string, Set<string>>(),
};

function prepare(row: SeasonalRowV4, weather: WeatherEntry, overrides?: {
  wind?: number;
  temperature?: [today: number, prior: number, older: number];
  date?: string;
}) {
  const { req: shared, env } = weather;
  const localDate = overrides?.date ?? shared.local_date;
  const baseEnvironment = shared.environment;
  const wind = overrides?.wind;
  const thermal = overrides?.temperature;
  const delta = thermal == null
    ? 0
    : thermal[0] - (baseEnvironment.daily_mean_air_temp_f ?? thermal[0]);
  const environment = {
    ...baseEnvironment,
    ...(wind != null && { wind_speed_mph: wind }),
    ...(thermal && {
      current_air_temp_f: thermal[0],
      daily_mean_air_temp_f: thermal[0],
      prior_day_mean_air_temp_f: thermal[1],
      day_minus_2_mean_air_temp_f: thermal[2],
      daily_high_air_temp_f: thermal[0] + 6,
      daily_low_air_temp_f: thermal[0] - 6,
    }),
    freshwater_timing_hours: baseEnvironment.freshwater_timing_hours?.map((
      hour,
    ) => ({
      ...hour,
      ...(wind != null && { windMph: wind, gustMph: wind + 2 }),
      ...(thermal && hour.airTempF != null &&
        { airTempF: hour.airTempF + delta }),
    })),
  };
  const engineData = {
    ...environment,
    hourly_wind_speed: wind == null || !Array.isArray(env.hourly_wind_speed)
      ? env.hourly_wind_speed
      : env.hourly_wind_speed.map((point) => ({
        ...point,
        value: wind,
      })),
    weather: { wind_speed_unit: "mph" },
  };
  const request: RecommenderRequest = {
    location: {
      latitude: shared.latitude,
      longitude: shared.longitude,
      state_code: shared.state_code ?? "MI",
      region_key: row.region_key,
      local_date: localDate,
      local_timezone: shared.local_timezone,
      month: Number(localDate.slice(5, 7)),
    },
    species: speciesKeys[row.species],
    context: row.water_type,
    water_clarity: "clear",
    recommendation_goal: "all_purpose",
    env_data: engineData,
  };
  return {
    request,
    environment,
    analysis: analyzeSharedConditions({
      ...shared,
      region_key: row.region_key,
      local_date: localDate,
      environment,
    }),
  };
}

function pickSide(plan: Plan, gear: typeof gears[number]): [Pick, Pick] {
  return gear === "lure"
    ? [plan.picks.lure_of_the_day, plan.picks.honorable_lure]
    : [plan.picks.fly_of_the_day, plan.picks.honorable_fly];
}

function countPick(stats: Stats, key: string, id: string) {
  const counts = stats.mostCommon[key] ??= {};
  counts[id] = (counts[id] ?? 0) + 1;
}

function controlled(pick: Pick) {
  return (pick.column === "bottom" || pick.column === "mid") &&
    (pick.primary_pace !== "fast" || pick.secondary_pace === "slow" ||
      pick.secondary_pace === "medium");
}

function record(
  stats: Stats,
  a: Plan,
  b: Plan,
  context: ReturnType<typeof prepare>,
  version: Version,
) {
  const catalog = version === "before" ? baselineProfiles : profiles;
  stats.pairs++;
  let duplicates = 0;
  for (const gear of gears) {
    const first = pickSide(a, gear);
    const next = pickSide(b, gear);
    const same = next.filter((pick) =>
      first.some((prior) => prior.id === pick.id)
    ).length;
    duplicates += same;
    if (gear === "lure") stats.repeatedLures += same;
    else stats.repeatedFlies += same;
  }
  stats.cleanChangeups += Number(duplicates === 0);
  stats.repeatedIds += duplicates;
  for (const [set, plan] of [["A", a], ["B", b]] as const) {
    stats.plans++;
    const picks = Object.values(plan.picks);
    const lurePool = plan.diagnostics.hard_gated_lure_candidate_count;
    const flyPool = plan.diagnostics.hard_gated_fly_candidate_count;
    stats.minLurePool = Math.min(stats.minLurePool, lurePool);
    stats.minFlyPool = Math.min(stats.minFlyPool, flyPool);
    stats.narrowPlans += Number(lurePool < 4 || flyPool < 4);
    stats.duplicates += Number(
      new Set(picks.map((pick) => pick.id)).size !== 4,
    );
    for (const gear of gears) {
      const [lead, backup] = pickSide(plan, gear);
      const qualification = plan.diagnostics.finalist_pools.find((pool) =>
        pool.side === gear && pool.slot === "top"
      );
      if (qualification?.pool_size === 1) {
        if (gear === "lure") stats.oneChoiceLeadLure++;
        else stats.oneChoiceLeadFly++;
      }
      stats.samePresentationPairs += Number(
        lead.presentation_group === backup.presentation_group,
      );
      stats.sameFamilyPairs += Number(
        lead.family_group === backup.family_group,
      );
      const profile = catalog.get(lead.id)!;
      const pb = plan.recommendation_goal === "big_fish";
      const upside = profile.goal_tags.includes("big_fish_upside");
      const action = profile.goal_tags.includes("reliable_action") ||
        profile.goal_tags.includes("versatile_search");
      const clarityFit = profile.clarity_strengths.includes(plan.water_clarity);
      stats.leads++;
      stats.leadGoalFits += Number(pb ? upside : action);
      stats.leadClarityFits += Number(clarityFit);
      if (pb) {
        stats.pbLeads++;
        stats.pbGoalFits += Number(upside);
        stats.pbSizeGuided += Number(
          lead.score_reasons.includes("goal:big_fish:size_up") && !upside,
        );
      } else {
        stats.actionLeads++;
        stats.actionGoalFits += Number(action);
        stats.actionClarityFits += Number(clarityFit);
        stats.actionUpside += Number(upside);
      }
      if (
        plan.species === "trout" && plan.water_clarity === "dirty" &&
        gear === "lure"
      ) {
        stats.murkyTroutLureLeads++;
        stats.murkyTroutLureFits += Number(clarityFit);
        stats.murkyTroutMovingLures += Number(
          murkyTroutMovingLures.has(lead.id),
        );
      }
      for (const pick of [lead, backup]) {
        const profile = catalog.get(pick.id)!;
        stats.compatibilityErrors += Number(
          !profile.species_allowed.includes(plan.species) ||
            !profile.water_types_allowed.includes(plan.water_type) ||
            (pick.is_surface &&
              plan.scenario_summary.surface_daily_gate === "closed"),
        );
        countPick(stats, gear, pick.id);
        countPick(
          stats,
          `${gear}:${pick === lead ? "lead" : "backup"}`,
          pick.id,
        );
        countPick(stats, `${gear}:${set}`, pick.id);
        const slots = selectedBySlot[version].get(pick.id) ?? new Set();
        slots.add(`${set}:${pick.slot}`);
        selectedBySlot[version].set(pick.id, slots);
        stats.surface += Number(pick.is_surface);
        if ((context.environment.daily_mean_air_temp_f ?? Infinity) <= 42) {
          stats.coldCount++;
          stats.coldControlled += Number(controlled(pick));
          stats.coldUpperOrSurface += Number(
            pick.column === "upper" || pick.is_surface,
          );
        }
        if (
          plan.species === "northern_pike" &&
          (context.environment.daily_high_air_temp_f ?? 0) >= 86
        ) {
          stats.hotPikeCount++;
          stats.hotPikeSurface += Number(pick.is_surface);
        }
      }
    }
  }
}

function pair(
  run: typeof baseline,
  context: ReturnType<typeof prepare>,
  seed: string,
) {
  const a = run(context.request, {
    seed: `${seed}|A|0`,
    poolSeed: seed,
    variant: "A",
    analysis: context.analysis,
  });
  const b = run(context.request, {
    seed: `${seed}|B|0`,
    poolSeed: seed,
    variant: "B",
    analysis: context.analysis,
    avoidLureIds: pickSide(a, "lure").map((pick) => pick.id),
    avoidFlyIds: pickSide(a, "fly").map((pick) => pick.id),
  });
  return [a, b] as const;
}

function compareAll(
  context: ReturnType<typeof prepare>,
  seed: string,
  row: SeasonalRowV4,
  mode: "matrix" | "historical" | "stress" = "matrix",
) {
  for (const version of versionKeys) {
    const cell = rowKey(row.species, row.region_key, row.month, row.water_type);
    const buckets = mode === "stress"
      ? [stress[version]]
      : mode === "historical"
      ? [historical[version]]
      : [
        summary[version],
        bySpecies[version][row.species] ??= newStats(),
        byCell[version][cell] ??= newStats(),
      ];
    try {
      const [a, b] = pair(versions[version], context, seed);
      for (const bucket of buckets) record(bucket, a, b, context, version);
      if (
        version === "after" &&
        b.diagnostics.finalist_pools.some((pool) =>
          pool.slot === "top" &&
          (pool.set_b_after_exact_id_avoidance_pool_size ?? 0) >= 2 &&
          pickSide(b, pool.side).some((pick) =>
            pickSide(a, pool.side).some((other) => pick.id === other.id)
          )
        )
      ) throw new Error("Changeup reused an ID despite two fresh alternatives");
    } catch (error) {
      for (const bucket of buckets) bucket.errors++;
      if (examples.length < 30) {
        examples.push(`${version} ${cell} ${seed}: ${error}`);
      }
    }
  }
}

function compareProbe(
  name: string,
  from: ReturnType<typeof prepare>,
  to: ReturnType<typeof prepare>,
  seed: string,
) {
  for (const version of versionKeys) {
    const stat = probes[version][name] ??= {
      count: 0,
      leadChanged: 0,
      surfaceChanged: 0,
      controlFrom: 0,
      controlTo: 0,
      windFitFrom: 0,
      windFitTo: 0,
      errors: 0,
    };
    const run = versions[version];
    try {
      const options = { seed, poolSeed: seed, variant: "A" } as const;
      const a = run(from.request, { ...options, analysis: from.analysis });
      const b = run(to.request, { ...options, analysis: to.analysis });
      const leads = (
        plan: Plan,
      ) => [plan.picks.lure_of_the_day, plan.picks.fly_of_the_day];
      stat.count++;
      stat.leadChanged += Number(
        leads(a).some((pick, index) =>
          pick.presentation_group !== leads(b)[index]!.presentation_group
        ),
      );
      stat.surfaceChanged += Number(
        a.scenario_summary.surface_daily_gate !==
          b.scenario_summary.surface_daily_gate,
      );
      stat.controlFrom += leads(a).filter(controlled).length;
      stat.controlTo += leads(b).filter(controlled).length;
      const windFit = (pick: Pick) =>
        profiles.get(pick.id)!.condition_tags.includes("wind_reaction");
      stat.windFitFrom += leads(a).filter(windFit).length;
      stat.windFitTo += leads(b).filter(windFit).length;
    } catch (error) {
      stat.errors++;
      if (examples.length < 30) {
        examples.push(`${version} probe ${name} ${seed}: ${error}`);
      }
    }
  }
}

const surfaceCases = [
  "calm_low_light",
  "calm_bright",
  "calm_and_low_light_separate",
  "windy_low_light",
  "gusty_low_light",
  "storm_low_light",
  "cold_front",
  "daily_only",
] as const;
type SurfaceCase = typeof surfaceCases[number];
type SurfaceTally = {
  plans: number;
  leads: number;
  backups: number;
  any: number;
  sameGear: number;
  missingLeadWindow: number;
};
const surfaceMatrix: Record<Version, Record<string, SurfaceTally>> = {
  before: {},
  after: {},
};

function replaySurfaceWindows(row: SeasonalRowV4, weather: WeatherEntry) {
  for (const testCase of surfaceCases) {
    const coldFront = testCase === "cold_front";
    const air = coldFront ? 37 : 68;
    const context = prepare(row, weather, { temperature: [air, 67, 66] });
    const hourly = Array.from({ length: 24 }, (_, hour) => {
      const brightMiddle = hour >= 10 && hour <= 15;
      const separated = testCase === "calm_and_low_light_separate";
      const storm = testCase === "storm_low_light" && !brightMiddle;
      const windMph = testCase === "windy_low_light"
        ? 17
        : testCase === "calm_bright" && !brightMiddle
        ? 14
        : separated && !brightMiddle
        ? 14
        : 4;
      const bright = testCase === "calm_bright" ||
        ((separated || testCase === "storm_low_light") && brightMiddle);
      return {
        minute: hour * 60,
        windMph,
        storm,
        cloudPct: bright ? 0 : 84,
        gustMph: testCase === "gusty_low_light" ? 27 : windMph + 2,
        airTempF: air,
      };
    });
    const environment = {
      ...context.environment,
      sunrise_local: "06:00",
      sunset_local: "20:00",
      cloud_cover_pct: testCase === "calm_bright" ? 0 : 84,
      wind_speed_mph: 4,
      freshwater_timing_hours: testCase === "daily_only" ? undefined : hourly,
      storm_risk_later_today: testCase === "storm_low_light",
    };
    const trip = {
      ...context,
      request: {
        ...context.request,
        env_data: { ...context.request.env_data, ...environment },
      },
      analysis: analyzeSharedConditions({
        ...weather.req,
        region_key: row.region_key,
        environment,
      }),
    };
    for (const recommendation_goal of goalSettings) {
      for (const version of versionKeys) {
        const plans = pair(versions[version], {
          ...trip,
          request: { ...trip.request, recommendation_goal },
        }, "surface-window");
        for (const plan of plans) {
          const all = Object.values(plan.picks);
          const leads = all.filter((pick) =>
            pick.is_surface && !pick.slot.startsWith("honorable")
          );
          const backups = all.filter((pick) =>
            pick.is_surface && pick.slot.startsWith("honorable")
          );
          const latestKey = rowKey(
            row.species,
            row.region_key,
            row.month,
            row.water_type,
          );
          for (
            const key of [
              testCase,
              `${testCase}|${row.species}`,
              `${testCase}|${latestKey}`,
            ]
          ) {
            const counts = surfaceMatrix[version][key] ??= {
              plans: 0,
              leads: 0,
              backups: 0,
              any: 0,
              sameGear: 0,
              missingLeadWindow: 0,
            };
            counts.plans++;
            counts.leads += leads.length;
            counts.backups += backups.length;
            counts.any += Number(leads.length + backups.length > 0);
            counts.sameGear += Number(
              gears.some((gear) =>
                pickSide(plan, gear).every((pick) => pick.is_surface)
              ),
            );
            counts.missingLeadWindow += leads.filter((pick) =>
              !/^Try the .+ window\./.test(pick.how_to_fish)
            ).length;
          }
        }
      }
    }
  }
}

for (const row of rows) {
  const month = String(row.month).padStart(2, "0");
  const weather = monthly.get(
    [referenceSite[row.region_key], `${month}-15`, row.water_type].join("|"),
  )!;
  const context = prepare(row, weather);
  replaySurfaceWindows(row, weather);
  for (const water_clarity of claritySettings) {
    for (const recommendation_goal of goalSettings) {
      const trip = {
        ...context,
        request: { ...context.request, water_clarity, recommendation_goal },
      };
      for (let i = 0; i < seeds; i++) compareAll(trip, `matrix-${i}`, row);
    }
  }
  const dateA = new Date(Date.UTC(2025, row.month, 0)).toISOString().slice(
    0,
    10,
  );
  const dateB = new Date(Date.UTC(2025, row.month, 1)).toISOString().slice(
    0,
    10,
  );
  const wind = context.environment.wind_speed_mph ?? 7;
  for (
    const [index, extreme] of [
      { wind: 4, temperature: [24, 23, 25] },
      { wind: 26, temperature: [91, 88, 86] },
      { wind: 13, temperature: [38, 70, 71] },
    ].entries()
  ) {
    const stressful = prepare(
      row,
      weather,
      extreme as Parameters<typeof prepare>[2],
    );
    compareAll(stressful, `stress-${index}`, row, "stress");
    compareAll(
      {
        ...stressful,
        request: {
          ...stressful.request,
          water_clarity: "dirty",
          recommendation_goal: "big_fish",
        },
      },
      `stress-${index}`,
      row,
      "stress",
    );
  }
  for (const version of versionKeys) {
    const tally = dailyRotation[version];
    const previous: [string, string] = ["", ""];
    const streaks = [0, 0];
    for (let day = 0; day < 10; day++) {
      const seed = `rotation-${day}`;
      try {
        const response = versions[version](context.request, {
          seed: `${seed}|A|0`,
          poolSeed: seed,
          variant: "A",
          analysis: context.analysis,
        });
        gears.forEach((gear, index) => {
          const id = pickSide(response, gear)[0].id;
          if (day > 0) {
            tally.comparisons++;
            tally.leadRepeats += Number(id === previous[index]);
          }
          streaks[index] = previous[index] === id ? streaks[index]! + 1 : 1;
          tally.longestStreak = Math.max(tally.longestStreak, streaks[index]!);
          previous[index] = id;
        });
      } catch (error) {
        if (examples.length < 30) {
          examples.push(
            `${version} rotation ${row.species} ${row.region_key} ${row.month}: ${error}`,
          );
        }
      }
    }
  }
  compareProbe(
    "wind13mph",
    prepare(row, weather, { wind: 4 }),
    prepare(row, weather, { wind: 17 }),
    "strong-wind-probe",
  );

  compareProbe(
    "mildDayWind13mph",
    prepare(row, weather, { wind: 4, temperature: [62, 62, 62] }),
    prepare(row, weather, { wind: 17, temperature: [62, 62, 62] }),
    "mild-wind-probe",
  );
  compareProbe(
    "monthBoundary",
    prepare(row, weather, { date: dateA, wind }),
    prepare(row, weather, { date: dateB, wind }),
    "boundary",
  );
  compareProbe(
    "wind0.2mph",
    prepare(row, weather, { wind: 13.9 }),
    prepare(row, weather, { wind: 14.1 }),
    "wind-probe",
  );
  compareProbe(
    "temp0.2F",
    prepare(row, weather, { temperature: [50, 52, 54] }),
    prepare(row, weather, { temperature: [50.2, 52, 54] }),
    "temp-probe",
  );
  compareProbe(
    "coldFront",
    prepare(row, weather, { temperature: [57, 56, 56] }),
    prepare(row, weather, { temperature: [42, 56, 56] }),
    "front-probe",
  );
}

for (const weather of routed) {
  const month = Number(weather.req.local_date.slice(5, 7));
  for (const species of Object.keys(speciesKeys)) {
    const row = indexed.get(
      rowKey(species, weather.req.region_key, month, weather.req.context),
    );
    if (!row || !weather.req.state_code) continue;
    historicalRegions.add(row.region_key);
    compareAll(
      prepare(row, weather),
      `archive|${weather.site}|${weather.req.local_date}`,
      row,
      "historical",
    );
  }
}

console.log(JSON.stringify(
  {
    rowCount: rows.length,
    regions: [...new Set(rows.map((row) => row.region_key))].sort(),
    historicalRegions: [...historicalRegions].sort(),
    seeds,
    summary,
    bySpecies,
    byCell,
    historical,
    stress,
    dailyRotation,
    probes,
    surfaceMatrix,
    examples,
    selectedBySlot: Object.fromEntries(versionKeys.map((version) => [
      version,
      Object.fromEntries(
        [...selectedBySlot[version]].map((
          [id, slots],
        ) => [id, [...slots].sort()]),
      ),
    ])),
  },
  null,
  2,
));

if (
  [summary.after, historical.after, stress.after].some((stats) =>
    stats.errors > 0 || stats.duplicates > 0 || stats.compatibilityErrors > 0
  ) || Object.values(probes.after).some((probe) => probe.errors > 0)
) {
  Deno.exitCode = 1;
}

for (const name of surfaceCases) {
  const stats = surfaceMatrix.after[name];
  const unsafe = name === "windy_low_light" || name === "gusty_low_light" ||
    name === "cold_front";
  if (
    !stats || stats.missingLeadWindow || stats.sameGear ||
    (name !== "calm_low_light" && stats.leads > 0) ||
    (unsafe && stats.any > 0)
  ) {
    console.error(`Unexpected topwater result for ${name}`, stats);
    Deno.exitCode = 1;
  }
}
