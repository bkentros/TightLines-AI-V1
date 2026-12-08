import { resolveActiveRunWindow } from "../metrics/dateWindow.ts";
import { resolvePushWatchEndDate } from "../metrics/seasonalAvailability.ts";
import { buildDirectEventSeries } from "../metrics/directEvent.ts";
import { resolveDirectEvent } from "../scoring/push.ts";
import {
  directEventWindowKeys,
  resolvePushReadWindow,
} from "../snapshot/refreshSlots.ts";
import type { RiverRunProfile } from "../types.ts";
import type { RiverRunFetch } from "./usgs.ts";

type MonthlyBaseline = readonly [
  flowP25: number,
  flowP75: number,
  trendCfs: number,
  trendPct: number,
  pushCfs: number,
  pushPct: number,
];
type ModelReach = {
  name: string;
  modelReachId: number;
  monthlyBaselines: readonly MonthlyBaseline[];
};
type FlowSeries = ReadonlyMap<number, number>;
type ArchivedPoint = { validAt: number; referenceAt: number; cfs: number };
type PushState =
  | "possible_push"
  | "fresh_flow_rise"
  | "no_fresh_rise"
  | "unavailable"
  | "outside_window";

const HOUR_MS = 60 * 60 * 1_000;
const MAX_MODEL_AGE_MS = 6 * HOUR_MS;
const CACHE_TTL_MS = 5 * 60 * 1_000;
const NWPS_REACHES_URL = "https://api.water.noaa.gov/nwps/v1/reaches";
const NWM_HISTORY_URL =
  "https://api.water.noaa.gov/nwm/v1/streamflow/forecast/nwm_feature_id";
const CFS_PER_CUBIC_METER_PER_SECOND = 35.3146667215;
const cachedSeries = new Map<
  number,
  { expiresAt: number; data: Promise<FlowSeries> }
>();
const cachedArchives = new Map<
  string,
  { expiresAt: number; data: Promise<Map<number, ArchivedPoint[]>> }
>();

export async function readNoaaModeledConditions(input: {
  reaches: readonly ModelReach[];
  run: RiverRunProfile;
  timezone: string;
  now: Date;
  localDate: string;
  refreshSlot: string;
  fetchFn?: RiverRunFetch;
}) {
  const { run, now, localDate, fetchFn = fetch } = input;
  const window = resolveActiveRunWindow(run, localDate);
  const holding = run.runType === "holding";
  const endDate = resolvePushWatchEndDate(run.runId, window, !holding);
  const monitoring = localDate >= window.startDate && localDate <= endDate;
  const localParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: input.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const [watchArchive, liveSeries] = await Promise.all([
    monitoring
      ? readAnalysisArchive(input.reaches, fetchFn)
      : new Map<number, ArchivedPoint[]>(),
    Promise.all(
      input.reaches.map((reach) => readFlowSeries(reach.modelReachId, fetchFn)),
    ),
  ]);
  const liveReads = input.reaches.map((reach, index) =>
    summarizeNoaaFlow(reach.monthlyBaselines, liveSeries[index], now)
  );
  const archive = !monitoring && liveReads.some((read) => read.asOf == null)
    ? await readAnalysisArchive(input.reaches, fetchFn)
    : watchArchive;
  const keys = directEventWindowKeys(localDate, input.refreshSlot);
  const windows = keys.map((key, index) => {
    const nominal = Date.parse(`${key.localDate}T${key.refreshSlot}:00Z`);
    const firstPass = nominal - (localTimeAsUtc(localParts, nominal) - nominal);
    const end = firstPass + (nominal - localTimeAsUtc(localParts, firstPass));
    const inSeason = key.localDate >= window.startDate &&
      key.localDate <= endDate;
    const states = input.reaches.map((reach, reachIndex): PushState => {
      if (!inSeason) return "outside_window";
      const archived = seriesAsOf(archive.get(reach.modelReachId) ?? [], end);
      const inWatch = (at: string) => {
        const date = new Date(localTimeAsUtc(localParts, Date.parse(at)))
          .toISOString().slice(0, 10);
        return date >= window.startDate;
      };
      const archiveRise = modeledRiseAt(
        reach.monthlyBaselines,
        archived,
        end,
        inWatch,
      );
      // The live product has no issue-by-issue archive. Use it at the latest
      // checkpoint only so it cannot retroactively fill an older history cell.
      const hasRise = archiveRise ??
        (index === keys.length - 1
          ? modeledRiseAt(
            reach.monthlyBaselines,
            liveSeries[reachIndex],
            end,
            inWatch,
          )
          : null);
      return hasRise === null
        ? "unavailable"
        : hasRise
        ? holding ? "fresh_flow_rise" : "possible_push"
        : "no_fresh_rise";
    });
    const positive = states.some((state) =>
      state === "possible_push" || state === "fresh_flow_rise"
    );
    const neutral = states.every((state) => state === "no_fresh_rise");
    const score = positive ? 64 : neutral ? 50 : null;
    return {
      ...key,
      ...resolvePushReadWindow(key.refreshSlot),
      conditionRefreshAt: new Date(end).toISOString(),
      label: positive
        ? holding ? "Fresh flow rise" : "Possible"
        : neutral
        ? "Neutral"
        : "No recorded read",
      score,
      status: score == null ? "missing" as const : "recorded" as const,
      states,
    };
  });
  const latestIndex = windows.length - 1;
  const latest = windows[latestIndex];
  const currentIndex =
    latest.states.every((state) => state === "unavailable") &&
      windows[latestIndex - 1].score != null
      ? latestIndex - 1
      : latestIndex;
  const recentWindowReads = windows.map((
    { states: _states, ...read },
    index,
  ) => ({
    ...read,
    isCurrent: index === currentIndex,
  }));
  const current = recentWindowReads[currentIndex];
  const lastSupportive = recentWindowReads.findLast((read) =>
    read.score === 64
  );
  const reaches = input.reaches.map((reach, index) => {
    const live = liveReads[index];
    const archived = summarizeNoaaFlow(
      reach.monthlyBaselines,
      seriesAsOf(archive.get(reach.modelReachId) ?? [], now.getTime()),
      now,
    );
    const flow = archived.asOf != null &&
        (live.asOf == null || archived.asOf > live.asOf)
      ? archived
      : live;
    return {
      name: reach.name,
      modelReachId: reach.modelReachId,
      ...flow,
      pushState: windows[currentIndex].states[index],
    };
  });
  const label = monitoring
    ? current.score == null ? "Unavailable" : current.label
    : localDate < window.startDate
    ? "Not monitoring yet"
    : "Complete";
  return {
    reaches,
    push: {
      label,
      score: monitoring ? current.score : null,
      modeledFlow: true as const,
    },
    pushHistory: {
      status: !monitoring
        ? localDate < window.startDate
          ? "not_started" as const
          : "complete" as const
        : current.score == null
        ? "unavailable" as const
        : current.score === 64
        ? "active_now" as const
        : lastSupportive
        ? "previously_recorded" as const
        : "none_recorded" as const,
      minimumSupportiveScore: 64,
      trackingStartDate: window.startDate,
      trackingEndDate: endDate,
      throughDate: current.localDate,
      currentWindow: current,
      recentWindowReads,
      ...(lastSupportive
        ? {
          lastSupportiveConditions: { ...lastSupportive, score: 64 },
        }
        : {}),
    },
  };
}

function localTimeAsUtc(format: Intl.DateTimeFormat, utc: number): number {
  const parts = Object.fromEntries(
    format.formatToParts(utc).map(({ type, value }) => [type, value]),
  );
  return Date.parse(
    `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`,
  );
}

function seriesAsOf(points: ArchivedPoint[], end: number): FlowSeries {
  const series = new Map<number, number>();
  for (const point of points) {
    if (
      point.referenceAt <= end && point.validAt <= end &&
      point.validAt > end - 80 * HOUR_MS
    ) {
      series.set(point.validAt, point.cfs);
    }
  }
  return series;
}

function readAnalysisArchive(
  reaches: readonly ModelReach[],
  fetchFn: RiverRunFetch,
) {
  const key = reaches.map((reach) => reach.modelReachId).join(",");
  if (fetchFn !== fetch) return fetchAnalysisArchive(key, fetchFn);
  const now = Date.now();
  const cached = cachedArchives.get(key);
  if (cached && now < cached.expiresAt) return cached.data;
  const data = fetchAnalysisArchive(key, fetchFn);
  cachedArchives.set(key, { expiresAt: now + CACHE_TTL_MS, data });
  return data;
}

async function fetchAnalysisArchive(
  reachIds: string,
  fetchFn: RiverRunFetch,
): Promise<Map<number, ArchivedPoint[]>> {
  try {
    const response = await fetchFn(
      `${NWM_HISTORY_URL}/${reachIds}/?configuration=analysis_assim`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4_500),
      },
    );
    if (response.ok) {
      return parseAnalysisArchive(
        await response.json(),
        reachIds.split(",").map(Number),
      );
    }
  } catch {
    // Missing historical windows are displayed as no reads.
  }
  return new Map();
}

export function parseAnalysisArchive(
  payload: unknown,
  reachIds: readonly number[],
): Map<number, ArchivedPoint[]> {
  const archive = new Map<number, ArchivedPoint[]>();
  if (!Array.isArray(payload)) return archive;
  for (const row of payload) {
    const id = row?.nwm_feature_id;
    const referenceAt = modelHour(row?.reference_datetime);
    if (
      !reachIds.includes(id) || referenceAt == null ||
      row.configuration !== "analysis_assim" ||
      row.units !== "CMS" || row.data_type !== "streamflow" ||
      !Array.isArray(row.forecast)
    ) continue;
    const member = row.forecast.find((entry: unknown) =>
      record(entry)?.member_id === 1
    );
    if (!Array.isArray(member?.timeseries)) continue;
    const points = archive.get(id) ?? [];
    for (const point of member.timeseries) {
      const validAt = modelHour(point?.valid_datetime);
      if (
        validAt != null && typeof point.value === "number" &&
        Number.isFinite(point.value) && point.value >= 0
      ) {
        points.push({
          validAt,
          referenceAt,
          cfs: point.value * CFS_PER_CUBIC_METER_PER_SECOND,
        });
      }
    }
    archive.set(id, points);
  }
  for (const points of archive.values()) {
    points.sort((a, b) => a.referenceAt - b.referenceAt);
  }
  return archive;
}

export function modeledRiseAt(
  baselines: readonly MonthlyBaseline[],
  series: FlowSeries,
  end: number,
  onsetInSeason: (at: string) => boolean,
): boolean | null {
  const observations = Array.from(
    { length: 80 },
    (_, index) => end - index * HOUR_MS,
  );
  const firstGap = observations.findIndex((time) => !series.has(time));
  // A complete current four-hour median and corresponding median 12 hours back.
  if (firstGap >= 0 && firstGap < 16) return null;
  const samples = buildDirectEventSeries({
    observations: firstGap < 0 ? observations : observations.slice(0, firstGap),
    refreshAtUtc: new Date(end).toISOString(),
    observedAt: (time) => new Date(time).toISOString(),
    value: (time) => series.get(time) ?? null,
    minimumObservationsPerWindow: 4,
  });
  if (
    !samples.some((sample) =>
      sample.value > 0 &&
      [12, 24].includes((end - Date.parse(sample.windowEndAt)) / HOUR_MS)
    )
  ) return null;
  const event = resolveDirectEvent({
    series: samples,
    direction: "rise",
    thresholds: (at) => {
      const [, , , , absolute, percent] = baselines[new Date(at).getUTCMonth()];
      return [{ absolute, percent }];
    },
    triggerWindows: [12, 24],
    persistenceHours: 48,
    fullRetentionFraction: 0.65,
    minimumRetentionFraction: 0.35,
  });
  return event.level > 0 && !!event.onsetAt && onsetInSeason(event.onsetAt);
}

function readFlowSeries(reachId: number, fetchFn: RiverRunFetch) {
  // In production the same reach analysis serves every species and season.
  if (fetchFn !== fetch) return fetchFlowSeries(reachId, fetchFn);
  const now = Date.now();
  const cached = cachedSeries.get(reachId);
  if (cached && now < cached.expiresAt) return cached.data;
  const data = fetchFlowSeries(reachId, fetchFn);
  cachedSeries.set(reachId, { expiresAt: now + CACHE_TTL_MS, data });
  return data;
}

async function fetchFlowSeries(
  reachId: number,
  fetchFn: RiverRunFetch,
): Promise<FlowSeries> {
  try {
    const response = await fetchFn(
      `${NWPS_REACHES_URL}/${reachId}/streamflow?series=analysis_assimilation`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4_500),
      },
    );
    if (response.ok) return parseNoaaFlowSeries(await response.json(), reachId);
  } catch {
    // The owner snapshot can still serve its other sections during a NOAA outage.
  }
  return new Map();
}

export function parseNoaaFlowSeries(
  payload: unknown,
  reachId: number,
): FlowSeries {
  const series = new Map<number, number>();
  const root = record(payload);
  const reach = record(root?.reach);
  const analysis = record(record(root?.analysisAssimilation)?.series);
  if (
    (reach?.reachId !== String(reachId) && reach?.reachId !== reachId) ||
    analysis?.units !== "ft³/s" || !Array.isArray(analysis.data)
  ) return series;

  const conflicts = new Set<number>();
  for (const entry of analysis.data) {
    const point = record(entry);
    const time = modelHour(point?.validTime);
    if (
      time == null || conflicts.has(time) || typeof point?.flow !== "number" ||
      !Number.isFinite(point.flow) || point.flow < 0
    ) continue;
    if (series.has(time) && series.get(time) !== point.flow) {
      series.delete(time);
      conflicts.add(time);
    } else {
      series.set(time, point.flow);
    }
  }
  return series;
}

function modelHour(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:00:00(?:\.0{1,3})?Z$/.test(value)
  ) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function summarizeNoaaFlow(
  monthlyBaselines: readonly MonthlyBaseline[],
  series: FlowSeries,
  now: Date,
) {
  const nowMs = now.getTime();
  const asOfMs = Math.max(
    ...Array.from(series.keys()).filter((time) => time <= nowMs),
  );
  const latest = series.get(asOfMs);
  if (latest == null || nowMs - asOfMs > MAX_MODEL_AGE_MS) {
    return {
      asOf: null,
      estimatedCfs: null,
      seasonalLabel: null,
      trend: null,
      typicalRangeCfs: null,
      changeCfs: null,
      percentChange: null,
    };
  }

  const modeledDate = new Date(asOfMs);
  const [p25, p75, trendCfs, trendPct] =
    monthlyBaselines[modeledDate.getUTCMonth()];
  const recent = Array.from(
    { length: 3 },
    (_, hour) => series.get(asOfMs - hour * HOUR_MS),
  );
  const current = recent.every((value) => value != null)
    ? median(recent)
    : latest;
  const seasonalLabel = current < p25
    ? "Below typical" as const
    : current > p75
    ? "Above typical" as const
    : "Near typical" as const;
  const flowRead = {
    asOf: modeledDate.toISOString(),
    estimatedCfs: Math.round(current),
    seasonalLabel,
    typicalRangeCfs: [p25, p75] as const,
  };

  // Each of the two three-hour windows must be anchored exactly 24 hours apart.
  // With a gap in the intervening series, keep the flow estimate and omit the event read.
  const hours = Array.from(
    { length: 27 },
    (_, hour) => series.get(asOfMs - hour * HOUR_MS),
  );
  if (!hours.every((value) => value != null)) {
    return { ...flowRead, trend: null, changeCfs: null, percentChange: null };
  }
  const earlier = median(hours.slice(-3));
  if (earlier <= 0) {
    return { ...flowRead, trend: null, changeCfs: null, percentChange: null };
  }

  const delta = current - earlier;
  const smoothed = hours.slice(0, -2).map((_, index) =>
    median(hours.slice(index, index + 3))
  );
  const swing = Math.max(...smoothed) - Math.min(...smoothed);
  const trend = passesThreshold(Math.abs(delta), earlier, trendCfs, trendPct)
    ? delta > 0 ? "Rising" as const : "Falling" as const
    : passesThreshold(swing, earlier, trendCfs, trendPct)
    ? "Variable" as const
    : "Steady" as const;
  return {
    ...flowRead,
    trend,
    changeCfs: delta,
    percentChange: 100 * delta / earlier,
  };
}

function passesThreshold(
  change: number,
  earlier: number,
  cfs: number,
  pct: number,
) {
  return change >= cfs && 100 * change / earlier >= pct;
}

function median(values: number[]): number {
  return values.toSorted((a, b) => a - b)[1];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value != null && typeof value === "object"
    ? value as Record<string, unknown>
    : undefined;
}
