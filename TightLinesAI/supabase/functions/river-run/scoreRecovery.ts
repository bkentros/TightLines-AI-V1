import type {
  RiverLiveConditions,
  RiverRunFetch,
  RiverRunProfile,
  StoredConditionRefresh,
} from "../_shared/riverRunEngine/index.ts";

// One request or protected batch only. Never share data across invocations,
// stations, date ranges, or providers. Body readers can be consumed repeatedly.
export function sharedObservations(fetchFn: RiverRunFetch): RiverRunFetch {
  const pending = new Map<string, ReturnType<RiverRunFetch>>();
  return (input, init) => {
    const url = new URL(input);
    const csv = url.hostname === "monitormywatershed.org" &&
      url.pathname === "/api/csv-values/";
    const usgs = url.hostname === "api.waterdata.usgs.gov" &&
      url.pathname.endsWith("/continuous/items");
    if ((!usgs && !csv) || (init?.method ?? "GET") !== "GET") {
      return fetchFn(input, init);
    }
    const key = url.href;
    const previous = pending.get(key);
    if (previous) return previous;
    const request = (async () => {
      const response = await fetchFn(input, init);
      if (!response.ok) {
        // A provider throttle applies to every consumer of this request.
        if ((response as { status?: number }).status !== 429) {
          pending.delete(key);
        }
        return response;
      }
      if (csv && response.text) {
        const body = await response.text();
        return {
          ok: true,
          text: async () => body,
          json: async () => JSON.parse(body),
        };
      }
      const body = await response.json();
      return { ok: true, json: async () => body };
    })().catch((error) => {
      pending.delete(key);
      throw error;
    });
    pending.set(key, request);
    return request;
  };
}

export function missingScores(
  run: RiverRunProfile,
  row: StoredConditionRefresh,
) {
  const caps = run.primitiveCapabilities;
  const missing: string[] = [];
  if (
    caps.fishability.status === "available" && row.fishability.score == null &&
    row.freshness.gauge !== "fresh"
  ) missing.push("fishability");
  if (
    caps.activity?.status === "available" &&
    row.activity?.label === "Unavailable" &&
    row.activity.score == null
  ) missing.push("activity");
  if (
    caps.push.status === "available" && row.push.label === "Unavailable" &&
    row.push.score == null
  ) missing.push("push");
  return missing;
}

export function retryDue(
  run: RiverRunProfile,
  row: StoredConditionRefresh,
  now: string,
) {
  return Date.parse(now) - Date.parse(row.conditionRefreshAt) >= 5 * 60_000 &&
    missingScores(run, row).length > 0;
}

export function wouldLoseScore(
  previous: StoredConditionRefresh,
  next: StoredConditionRefresh,
) {
  return (["activity", "push", "fishability"] as const).some((k) =>
    previous[k]?.score != null && next[k]?.score == null
  );
}

export function scoreHealth(
  run: RiverRunProfile,
  row: StoredConditionRefresh,
  live: RiverLiveConditions,
) {
  const missing = missingScores(run, row);
  const freshHydraulics = live.metrics.some((m) =>
    m.freshness === "fresh" && m.value != null &&
    m.siteId === row.sourceMetrics.gauge?.siteId &&
    m.metric === row.sourceMetrics.gauge?.primaryMetric
  );
  const inconsistent = (missing.length > 0 && freshHydraulics &&
    row.freshness.gauge !== "fresh") ||
    (missing.includes("activity") && row.freshness.weather === "missing");
  return { missingScores: missing, inconsistent };
}
