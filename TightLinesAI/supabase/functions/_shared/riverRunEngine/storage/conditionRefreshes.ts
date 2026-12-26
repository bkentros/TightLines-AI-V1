import type {
  RiverRunConditionRefreshRow,
  RiverRunStorageResult,
  StoredConditionRefresh,
  SupabaseLikeClient,
} from "./types.ts";
import { storageError } from "./types.ts";
import type { ActivityResult } from "../scoring/activity.ts";

export const CONDITION_REFRESH_TABLE = "river_run_condition_refreshes";
export const CONDITION_REFRESH_ON_CONFLICT =
  "river_id,run_id,local_date,refresh_slot,engine_version,config_version";

export type LastSupportivePushConditions = {
  localDate: string;
  refreshSlot: string;
  conditionRefreshAt: string;
  score: number;
  label: string;
};

export type RecentDailyPushConditions =
  | {
    localDate: string;
    status: "supportive_window";
    refreshSlot: string;
    conditionRefreshAt: string;
    score: number;
    label: string;
  }
  | {
    localDate: string;
    status: "no_supportive_window";
    refreshSlot: string;
    conditionRefreshAt: string;
    score: number;
    label: string;
  };

export type PushWindowConditions = {
  localDate: string;
  refreshSlot: string;
  conditionRefreshAt: string;
  score: number;
  label: string;
};

export function serializeConditionRefresh(
  refresh: StoredConditionRefresh,
): RiverRunConditionRefreshRow {
  return {
    river_id: refresh.riverId,
    run_id: refresh.runId,
    local_date: refresh.localDate,
    refresh_slot: refresh.refreshSlot,
    condition_refresh_at: refresh.conditionRefreshAt,
    push: refresh.push,
    fishability: refresh.fishability,
    activity: refresh.activity,
    source_metrics: refresh.sourceMetrics,
    freshness: refresh.freshness,
    data_quality: refresh.dataQuality,
    interpretation_note: refresh.interpretationNote ?? null,
    reason_codes: refresh.reasonCodes,
    engine_version: refresh.engineVersion,
    config_version: refresh.configVersion,
  };
}

export function deserializeConditionRefresh(
  row: RiverRunConditionRefreshRow,
): StoredConditionRefresh {
  return {
    riverId: row.river_id,
    runId: row.run_id,
    localDate: row.local_date,
    refreshSlot: row.refresh_slot as StoredConditionRefresh["refreshSlot"],
    conditionRefreshAt: row.condition_refresh_at,
    push: row.push,
    fishability: row.fishability,
    activity: row.activity ?? null,
    sourceMetrics: row.source_metrics,
    freshness: row.freshness,
    dataQuality: row.data_quality,
    interpretationNote: row.interpretation_note ?? undefined,
    reasonCodes: row.reason_codes,
    engineVersion: row.engine_version,
    configVersion: row.config_version,
  };
}

export async function upsertConditionRefresh(
  client: SupabaseLikeClient,
  refresh: StoredConditionRefresh,
  previousRefreshAt?: string,
): Promise<RiverRunStorageResult<StoredConditionRefresh>> {
  const query = client.from(CONDITION_REFRESH_TABLE);
  const row = serializeConditionRefresh(refresh);
  // A concurrent user or the hourly job may already have repaired this slot.
  // Only replace the exact incomplete row we read.
  if (previousRefreshAt && !query.update) {
    throw new Error("Conditional updates unavailable");
  }
  const write = previousRefreshAt
    ? query.update!(row)
      .eq("river_id", row.river_id).eq("run_id", row.run_id)
      .eq("local_date", row.local_date).eq("refresh_slot", row.refresh_slot)
      .eq("engine_version", row.engine_version).eq(
        "config_version",
        row.config_version,
      )
      .eq("condition_refresh_at", previousRefreshAt)
    : query.upsert(row, { onConflict: CONDITION_REFRESH_ON_CONFLICT });
  const response = await write.select().maybeSingle();
  if (previousRefreshAt && !response.error && !response.data) {
    return await getConditionRefresh(client, refresh);
  }

  const error = storageError(response.error);
  if (error) return { data: null, found: false, error };
  if (!response.data) return { data: null, found: false, error: null };
  return {
    data: deserializeConditionRefresh(
      response.data as RiverRunConditionRefreshRow,
    ),
    found: true,
    error: null,
  };
}

export async function getConditionRefresh(
  client: SupabaseLikeClient,
  key: {
    riverId: string;
    runId: string;
    localDate: string;
    refreshSlot: string;
    engineVersion: string;
    configVersion: string;
  },
): Promise<RiverRunStorageResult<StoredConditionRefresh>> {
  const response = await client
    .from(CONDITION_REFRESH_TABLE)
    .select()
    .eq("river_id", key.riverId)
    .eq("run_id", key.runId)
    .eq("local_date", key.localDate)
    .eq("refresh_slot", key.refreshSlot)
    .eq("engine_version", key.engineVersion)
    .eq("config_version", key.configVersion)
    .maybeSingle();

  const error = storageError(response.error);
  if (error) return { data: null, found: false, error };
  if (!response.data) return { data: null, found: false, error: null };
  return {
    data: deserializeConditionRefresh(
      response.data as RiverRunConditionRefreshRow,
    ),
    found: true,
    error: null,
  };
}

export async function getLatestPriorActivity(
  client: SupabaseLikeClient,
  key: {
    riverId: string;
    runId: string;
    localDate: string;
    beforeRefreshSlot: string;
    targetDate: string;
  },
): Promise<RiverRunStorageResult<ActivityResult>> {
  const query = client
    .from(CONDITION_REFRESH_TABLE)
    .select("refresh_slot,condition_refresh_at,activity")
    .eq("river_id", key.riverId)
    .eq("run_id", key.runId)
    .eq("local_date", key.localDate)
    .order("refresh_slot", { ascending: false })
    .limit(24);
  const response = await (query as unknown as Promise<{
    data: Partial<RiverRunConditionRefreshRow>[] | null;
    error: null | { message?: string; code?: string; details?: unknown };
  }>);
  const error = storageError(response.error);
  if (error) return { data: null, found: false, error };
  const row = (response.data ?? [])
    .filter((candidate) =>
      typeof candidate.refresh_slot === "string" &&
      candidate.refresh_slot < key.beforeRefreshSlot &&
      candidate.activity?.targetDate === key.targetDate &&
      Array.isArray(candidate.activity.blocks)
    )
    .sort((left, right) => {
      const slotOrder = (right.refresh_slot ?? "").localeCompare(
        left.refresh_slot ?? "",
      );
      if (slotOrder !== 0) return slotOrder;
      return (right.condition_refresh_at ?? "").localeCompare(
        left.condition_refresh_at ?? "",
      );
    })[0];
  if (!row?.activity) return { data: null, found: false, error: null };
  return { data: row.activity, found: true, error: null };
}

export async function getLastSupportivePushConditions(
  client: SupabaseLikeClient,
  key: {
    riverId: string;
    runId: string;
    trackingStartDate: string;
    throughDate: string;
    minimumScore: number;
    rulesVersion: string;
  },
): Promise<RiverRunStorageResult<LastSupportivePushConditions>> {
  const query = client
    .from(CONDITION_REFRESH_TABLE)
    .select("local_date,refresh_slot,condition_refresh_at,push")
    .eq("river_id", key.riverId)
    .eq("run_id", key.runId)
    .eq("push->>rulesVersion", key.rulesVersion)
    .gte("local_date", key.trackingStartDate)
    .lte("local_date", key.throughDate)
    .gte("push->score", key.minimumScore)
    .order("condition_refresh_at", { ascending: false })
    .limit(1000);

  const response = await (query as unknown as Promise<{
    data: Partial<RiverRunConditionRefreshRow>[] | null;
    error: null | { message?: string; code?: string; details?: unknown };
  }>);
  const error = storageError(response.error);
  if (error) return { data: null, found: false, error };
  const row = (response.data ?? []).find((candidate) =>
    candidate.push?.rulesVersion === key.rulesVersion
  );
  if (!row) return { data: null, found: false, error: null };
  const score = row.push?.score;
  if (
    typeof row.local_date !== "string" ||
    typeof row.refresh_slot !== "string" ||
    typeof row.condition_refresh_at !== "string" ||
    typeof score !== "number" ||
    !Number.isFinite(score) ||
    typeof row.push?.label !== "string"
  ) {
    return {
      data: null,
      found: false,
      error: {
        message: "Stored supportive Push history row is invalid.",
      },
    };
  }
  return {
    data: {
      localDate: row.local_date,
      refreshSlot: row.refresh_slot,
      conditionRefreshAt: row.condition_refresh_at,
      score,
      label: row.push.label,
    },
    found: true,
    error: null,
  };
}

export async function getRecentDailyPushConditions(
  client: SupabaseLikeClient,
  key: {
    riverId: string;
    runId: string;
    trackingStartDate: string;
    throughDate: string;
    maximumDays: number;
    minimumSupportiveScore: number;
    rulesVersion: string;
  },
): Promise<RiverRunStorageResult<RecentDailyPushConditions[]>> {
  const query = client
    .from(CONDITION_REFRESH_TABLE)
    .select("local_date,refresh_slot,condition_refresh_at,push")
    .eq("river_id", key.riverId)
    .eq("run_id", key.runId)
    .eq("push->>rulesVersion", key.rulesVersion)
    .gte("local_date", key.trackingStartDate)
    .lte("local_date", key.throughDate)
    .order("condition_refresh_at", { ascending: false })
    // Retain enough rows for seven completed days even if the refresh cadence
    // becomes more frequent than the current four-hour schedule.
    .limit(key.maximumDays * 24);

  const result = await (query as unknown as Promise<{
    data: Partial<RiverRunConditionRefreshRow>[] | null;
    error: null | { message?: string; code?: string; details?: unknown };
  }>);
  const error = storageError(result.error);
  if (error) return { data: null, found: false, error };

  const rows = result.data ?? [];
  const days = new Map<
    string,
    {
      hasNumericRead: boolean;
      strongest?: PushWindowConditions;
    }
  >();
  for (const row of rows) {
    const score = row.push?.score;
    if (row.push?.rulesVersion !== key.rulesVersion) continue;
    if (
      typeof row.local_date !== "string" ||
      typeof row.refresh_slot !== "string" ||
      typeof row.condition_refresh_at !== "string" ||
      (score !== null &&
        (typeof score !== "number" || !Number.isFinite(score))) ||
      typeof row.push?.label !== "string"
    ) {
      return {
        data: null,
        found: false,
        error: {
          message: "Stored daily Push history row is invalid.",
        },
      };
    }
    const day = days.get(row.local_date) ?? { hasNumericRead: false };
    if (typeof score === "number") {
      day.hasNumericRead = true;
      if (
        !day.strongest || score > day.strongest.score ||
        score === day.strongest.score &&
          row.condition_refresh_at > day.strongest.conditionRefreshAt
      ) {
        day.strongest = {
          localDate: row.local_date,
          refreshSlot: row.refresh_slot,
          conditionRefreshAt: row.condition_refresh_at,
          score,
          label: row.push.label,
        };
      }
    }
    days.set(row.local_date, day);
  }
  const dailyReads = [...days.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .flatMap<RecentDailyPushConditions>(([_localDate, day]) => {
      if (day.strongest) {
        return [{
          ...day.strongest,
          status: day.strongest.score >= key.minimumSupportiveScore
            ? "supportive_window" as const
            : "no_supportive_window" as const,
        }];
      }
      if (!day.hasNumericRead) return [];
      return [];
    })
    .slice(0, key.maximumDays);
  return {
    data: dailyReads,
    found: dailyReads.length > 0,
    error: null,
  };
}

export async function getPushConditionsForDate(
  client: SupabaseLikeClient,
  key: {
    riverId: string;
    runId: string;
    localDate: string;
    throughConditionRefreshAt: string;
    rulesVersion: string;
  },
): Promise<RiverRunStorageResult<PushWindowConditions[]>> {
  const query = client
    .from(CONDITION_REFRESH_TABLE)
    .select("local_date,refresh_slot,condition_refresh_at,push")
    .eq("river_id", key.riverId)
    .eq("run_id", key.runId)
    .eq("push->>rulesVersion", key.rulesVersion)
    .eq("local_date", key.localDate)
    .lte("condition_refresh_at", key.throughConditionRefreshAt)
    .order("condition_refresh_at", { ascending: true })
    .limit(24);
  const result = await (query as unknown as Promise<{
    data: Partial<RiverRunConditionRefreshRow>[] | null;
    error: null | { message?: string; code?: string; details?: unknown };
  }>);
  const error = storageError(result.error);
  if (error) return { data: null, found: false, error };

  const latestByWindow = new Map<string, PushWindowConditions>();
  for (const row of result.data ?? []) {
    // The 21:00 refresh exists to publish tomorrow's Activity outlook. It is
    // not one of Push's six four-hour checkpoints and must never replace the
    // actual 20:00 Push read in history.
    if (row.refresh_slot === "21:00") continue;
    const score = row.push?.score;
    if (row.push?.rulesVersion !== key.rulesVersion) continue;
    if (
      typeof row.local_date !== "string" ||
      typeof row.refresh_slot !== "string" ||
      typeof row.condition_refresh_at !== "string" ||
      typeof score !== "number" ||
      !Number.isFinite(score) ||
      typeof row.push?.label !== "string"
    ) continue;
    const refreshSlot = row.refresh_slot;
    const candidate = {
      localDate: row.local_date,
      refreshSlot,
      conditionRefreshAt: row.condition_refresh_at,
      score,
      label: row.push.label,
    };
    const previous = latestByWindow.get(refreshSlot);
    if (
      !previous || candidate.conditionRefreshAt > previous.conditionRefreshAt
    ) {
      latestByWindow.set(refreshSlot, candidate);
    }
  }
  const data = [...latestByWindow.values()].sort((left, right) =>
    left.refreshSlot.localeCompare(right.refreshSlot)
  );
  return { data, found: data.length > 0, error: null };
}
