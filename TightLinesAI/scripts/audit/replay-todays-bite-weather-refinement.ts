import { buildSharedEngineRequestFromEnvData } from "../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts";
import { analyzeSharedConditions } from "../../supabase/functions/_shared/howFishingEngine/analyzeSharedConditions.ts";
import {
  runHowFishingReport,
  runHowFishingScoreOnly,
} from "../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
import {
  freshwaterWindowReason,
  localFishingClock,
  remainingFreshwaterWindows,
} from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows.ts";
import { freshwaterWeatherRegime } from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";
import { runDailyPicksSurface } from "../../supabase/functions/_shared/recommenderEngine/dailyPicks/runDailyPicksSurface.ts";
import { materializeForecastEnvForDate } from "../../lib/forecastSnapshot.ts";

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

const [baselinePath, capturePath, auditMode] = Deno.args;
if (!baselinePath?.startsWith("/") || !capturePath) {
  throw new Error(
    "Provide the absolute baseline _shared path and the gzip weather capture",
  );
}
const old = {
  build: (await import(
    `file://${baselinePath}/howFishingEngine/request/buildFromEnvData.ts`
  ))
    .buildSharedEngineRequestFromEnvData as typeof buildSharedEngineRequestFromEnvData,
  analyze: (await import(
    `file://${baselinePath}/howFishingEngine/analyzeSharedConditions.ts`
  ))
    .analyzeSharedConditions as typeof analyzeSharedConditions,
  report: (await import(
    `file://${baselinePath}/howFishingEngine/runHowFishingReport.ts`
  ))
    .runHowFishingReport as typeof runHowFishingReport,
  picks: (await import(
    `file://${baselinePath}/recommenderEngine/dailyPicks/runDailyPicksSurface.ts`
  ))
    .runDailyPicksSurface as typeof runDailyPicksSurface,
};

const priorWindows = auditMode === "--continuous-timing"
  ? (await import(
    `file://${baselinePath}/howFishingEngine/timing/freshwaterWindows.ts`
  ))
    .remainingFreshwaterWindows as typeof remainingFreshwaterWindows
  : null;

type TimingCounts = {
  reports: number;
  beforeWindows: number;
  afterWindows: number;
  beforeReasons: Record<string, number>;
  afterReasons: Record<string, number>;
};
const timingByWeather: Record<string, TimingCounts> = {};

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
const recorded: {
  site: string;
  date: string;
  context: typeof contexts[number];
  before: number;
  after: number;
  change: number;
  oldBand: string;
  newBand: string;
}[] = [];
let parity = 0;
let windowCount = 0;
let stormWindowConflicts = 0;
let baselineStormConflicts = 0;
let stormCases = 0;
let stormStressCases = 0;
let baselineStormStressConflicts = 0;
let candidateStormStressConflicts = 0;
let dailyPicks = 0;
let dailyPicksChanged = 0;
let dailyPicksSupportChanged = 0;
const boundaryOutliers: {
  site: string;
  date: string;
  context: string;
  before: number;
  after: number;
}[] = [];
const perturb = {
  pressure: {
    count: 0,
    beforeMax: 0,
    afterMax: 0,
    beforeOver3: 0,
    afterOver3: 0,
  },
  airTemp: {
    count: 0,
    beforeMax: 0,
    afterMax: 0,
    beforeOver3: 0,
    afterOver3: 0,
  },
  monthBoundary: {
    count: 0,
    beforeMax: 0,
    afterMax: 0,
    beforeOver3: 0,
    afterOver3: 0,
  },
};

function perturbation(
  key: keyof typeof perturb,
  before: number,
  after: number,
) {
  const result = perturb[key];
  result.count++;
  result.beforeMax = Math.max(result.beforeMax, before);
  result.afterMax = Math.max(result.afterMax, after);
  result.beforeOver3 += Number(before > 3);
  result.afterOver3 += Number(after > 3);
}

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
    const utcMidnight = Date.parse(`${date}T00:00:00Z`);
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
      const [beforeReq, afterReq] = [
        old.build,
        buildSharedEngineRequestFromEnvData,
      ]
        .map((build) =>
          build(
            site.latitude,
            site.longitude,
            date,
            timezone,
            context,
            env,
            0,
            { useCalendarDayProfileForToday: true },
          )
        );
      const before = old.report(beforeReq);
      const after = runHowFishingReport(afterReq);
      parity += Number(after.score !== runHowFishingScoreOnly(afterReq));
      recorded.push({
        site: site.name,
        date,
        context,
        before: before.score,
        after: after.score,
        change: after.score - before.score,
        oldBand: before.band,
        newBand: after.band,
      });
      const plan = after.freshwater_timing_plan!;
      const hours = afterReq.environment.freshwater_timing_hours ?? [];
      const storms = hours.filter((hour) => hour.storm);
      const windows = remainingFreshwaterWindows(plan, 0);
      windowCount += Number(windows.length > 0);
      if (priorWindows && before.freshwater_timing_plan) {
        const regime = freshwaterWeatherRegime(afterReq);
        const key = regime.cold >= 0.70
          ? "cold"
          : regime.heat >= 0.58
          ? "hot"
          : regime.cold < 0.12 && regime.heat < 0.12
          ? "mild"
          : "transition";
        const count = timingByWeather[key] ??= {
          reports: 0,
          beforeWindows: 0,
          afterWindows: 0,
          beforeReasons: {},
          afterReasons: {},
        };
        const previous = priorWindows(before.freshwater_timing_plan, 0);
        const oldReason = previous.length
          ? before.freshwater_timing_plan.reason ?? "unspecified"
          : "no_window";
        const newReason = freshwaterWindowReason(windows) ?? "no_window";
        count.reports++;
        count.beforeWindows += Number(previous.length > 0);
        count.afterWindows += Number(windows.length > 0);
        count.beforeReasons[oldReason] = (count.beforeReasons[oldReason] ?? 0) +
          1;
        count.afterReasons[newReason] = (count.afterReasons[newReason] ?? 0) +
          1;
      }
      if (storms.length) stormCases++;
      const oldPeriods = [[300, 420], [420, 660], [660, 1020], [1020, 1260]];
      if (
        storms.some((hour) =>
          oldPeriods.some(([start, end], i) =>
            before.highlighted_periods?.[i] && start <= hour.minute &&
            hour.minute < end
          )
        )
      ) baselineStormConflicts++;
      if (
        storms.some((hour) =>
          windows.some((window) =>
            window.start < hour.minute + 60 && window.end > hour.minute
          )
        )
      ) stormWindowConflicts++;

      if (date.endsWith("-01") || date.endsWith("-15")) {
        const variations = [
          ["pressure", (req: typeof afterReq, sign: number) => ({
            ...req,
            environment: {
              ...req.environment,
              pressure_history_mb: req.environment.pressure_history_mb
                ?.map((p, i) => p == null ? null : p + sign * (i / 47) * 0.1),
            },
          })],
          ["airTemp", (req: typeof afterReq, sign: number) => ({
            ...req,
            environment: {
              ...req.environment,
              daily_mean_air_temp_f:
                (req.environment.daily_mean_air_temp_f ?? 0) + sign * 0.1,
            },
          })],
        ] as const;
        for (const [key, vary] of variations) {
          const oldChange = Math.abs(
            old.analyze(vary(beforeReq, 1)).scored.score -
              old.analyze(vary(beforeReq, -1)).scored.score,
          );
          const newChange = Math.abs(
            analyzeSharedConditions(vary(afterReq, 1)).scored.score -
              analyzeSharedConditions(vary(afterReq, -1)).scored.score,
          );
          perturbation(key, oldChange, newChange);
        }
        if (date.endsWith("-01")) {
          const yesterday = new Date(utcMidnight - 86400_000).toISOString()
            .slice(0, 10);
          const oldJump = Math.abs(
            before.score -
              old.analyze({ ...beforeReq, local_date: yesterday }).scored.score,
          );
          const newJump = Math.abs(
            after.score - analyzeSharedConditions({
              ...afterReq,
              local_date: yesterday,
            }).scored.score,
          );
          perturbation("monthBoundary", oldJump, newJump);
          if (newJump > 3 || oldJump > 3) {
            boundaryOutliers.push({
              site: site.name,
              date,
              context,
              before: oldJump,
              after: newJump,
            });
          }
        }
      }

      if (date.endsWith("-15")) {
        for (const stormHour of [6, 18]) {
          const code = env.hourly_weather_code as {
            time_utc: string;
            value: number;
          }[];
          const stormEnv = {
            ...env,
            hourly_weather_code: code.map((point) =>
              localFishingClock(new Date(point.time_utc), timezone).minute ===
                  stormHour * 60
                ? { ...point, value: 95 }
                : point
            ),
          };
          const baseStorm = old.report(old.build(
            site.latitude,
            site.longitude,
            date,
            timezone,
            context,
            stormEnv,
            0,
            { useCalendarDayProfileForToday: true },
          ));
          const candidateStorm = runHowFishingReport(
            buildSharedEngineRequestFromEnvData(
              site.latitude,
              site.longitude,
              date,
              timezone,
              context,
              stormEnv,
              0,
              { useCalendarDayProfileForToday: true },
            ),
          );
          const candidatePlan = candidateStorm.freshwater_timing_plan!;
          const h = stormHour * 60;
          stormStressCases++;
          baselineStormStressConflicts += Number(
            priorWindows && baseStorm.freshwater_timing_plan
              ? priorWindows(baseStorm.freshwater_timing_plan, 0).some((slot) =>
                slot.start < h + 60 && slot.end > h
              )
              : oldPeriods.some(([start, end], index) =>
                baseStorm.highlighted_periods?.[index] && start <= h && end > h
              ),
          );
          candidateStormStressConflicts += Number(
            remainingFreshwaterWindows(candidatePlan, 0)
              .some((slot) => slot.start < h + 60 && slot.end > h),
          );
        }
        for (
          const species of [
            "largemouth_bass",
            "smallmouth_bass",
            "pike_musky",
          ] as const
        ) {
          const picks = (
            run: typeof runDailyPicksSurface,
            analyze: typeof analyzeSharedConditions,
            req: typeof afterReq,
          ) => {
            if (!req.state_code) return null;
            try {
              const output = run({
                location: {
                  latitude: req.latitude,
                  longitude: req.longitude,
                  state_code: req.state_code,
                  region_key: req.region_key,
                  local_date: req.local_date,
                  local_timezone: req.local_timezone,
                  month: Number(date.slice(5, 7)),
                },
                species,
                context,
                water_clarity: "clear",
                recommendation_goal: "all_purpose",
                env_data: req.environment,
              }, {
                seed:
                  `weather-refinement|${site.name}|${date}|${context}|${species}`,
                variant: "A",
                analysis: analyze(req),
              });
              return Object.values(output.picks).map((pick) => pick.id);
            } catch (error) {
              if (
                error instanceof Error &&
                error.name === "DailyPicksSeasonalRowMissingError"
              ) return null;
              throw error;
            }
          };
          const oldPicks = picks(old.picks, old.analyze, beforeReq);
          const newPicks = picks(
            runDailyPicksSurface,
            analyzeSharedConditions,
            afterReq,
          );
          if (!!oldPicks !== !!newPicks) dailyPicksSupportChanged++;
          if (oldPicks && newPicks) {
            if (new Set(newPicks).size !== newPicks.length) {
              throw new Error("Duplicate Daily Picks");
            }
            dailyPicks++;
            dailyPicksChanged += Number(
              JSON.stringify(oldPicks) !== JSON.stringify(newPicks),
            );
          }
        }
      }
    }
  }
  console.error(`Replayed ${site.name}`);
}

const quantile = (values: number[], fraction: number) =>
  values.toSorted((a, b) => a - b)[Math.floor(fraction * (values.length - 1))];
function summary(rows: typeof recorded) {
  const mean = (values: number[]) =>
    Number(
      (values.reduce((total, value) => total + value, 0) / values.length)
        .toFixed(2),
    );
  const scores = (field: "before" | "after", band: "oldBand" | "newBand") => {
    const values = rows.map((row) => row[field]);
    return {
      mean: mean(values),
      min: Math.min(...values),
      p25: quantile(values, .25),
      median: quantile(values, .50),
      p75: quantile(values, .75),
      max: Math.max(...values),
      lowerTail: values.filter((v) => v <= 2).length,
      upperTail: values.filter((v) => v >= 98).length,
      bands: Object.fromEntries(["Tough", "Poor", "Fair", "Good", "Prime"]
        .map((key) => [key, rows.filter((row) => row[band] === key).length])),
    };
  };
  const before = scores("before", "oldBand");
  const after = scores("after", "newBand");
  return {
    count: rows.length,
    before,
    after,
    meanChange: mean(rows.map((row) => row.change)),
    exact: rows.filter((row) => row.change === 0).length,
    onePointOrLess: rows.filter((row) => Math.abs(row.change) <= 10).length,
    p95AbsoluteChange: quantile(rows.map((row) => Math.abs(row.change)), .95),
    maxAbsoluteChange: Math.max(...rows.map((row) => Math.abs(row.change))),
  };
}

console.log(JSON.stringify(
  {
    overall: summary(recorded),
    months: Object.fromEntries(Array.from({ length: 12 }, (_, i) => {
      const month = String(i + 1).padStart(2, "0");
      return [
        month,
        summary(recorded.filter((row) => row.date.slice(5, 7) === month)),
      ];
    })),
    byContext: Object.fromEntries(contexts.map((context) => [
      context,
      summary(recorded.filter((row) => row.context === context)),
    ])),
    bySite: Object.fromEntries(capture.sites.map(({ name }) => [
      name,
      summary(recorded.filter((row) => row.site === name)),
    ])),
    largestChanges: recorded.toSorted((a, b) =>
      Math.abs(b.change) - Math.abs(a.change)
    ).slice(0, 30),
    maxByContext: contexts.map((context) =>
      recorded.filter((r) => r.context === context).toSorted((a, b) =>
        b.after - a.after
      )[0]
    ),
    minByContext: contexts.map((context) =>
      recorded.filter((r) => r.context === context).toSorted((a, b) =>
        a.after - b.after
      )[0]
    ),
    parity,
    windowCount,
    stormCases,
    baselineStormConflicts,
    stormWindowConflicts,
    perturb,
    dailyPicks,
    dailyPicksChanged,
    dailyPicksSupportChanged,
    boundaryOutliers,
    stormStressCases,
    baselineStormStressConflicts,
    candidateStormStressConflicts,
    ...(priorWindows ? { timingByWeather } : {}),
  },
  null,
  2,
));
