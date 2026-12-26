// Bound CPU per Edge invocation while keeping each river's sensors and
// fish-count feeds together. The hourly job still receives one outcome.
export async function refreshBatches(
  targets: { river: { riverId: string }; run: { runId: string } }[],
  send: (ids: string[]) => Promise<Response>,
) {
  const ids = [...new Set(targets.map((t) => t.river.riverId))];
  const queue: string[][] = [];
  while (ids.length) queue.push(ids.splice(0, 3));
  const results: Record<string, unknown>[] = [];
  const fishCountResults: Record<string, unknown>[] = [];
  let failedCount = 0;
  async function worker() {
    for (;;) {
      const batch = queue.shift();
      if (!batch) return;
      const expected = targets.filter((t) => batch.includes(t.river.riverId));
      try {
        const response = await send(batch);
        const body = await response.json();
        if (
          ![200, 503].includes(response.status) ||
          !Number.isSafeInteger(body.failedCount) || body.failedCount < 0 ||
          (response.ok !== (body.failedCount === 0)) ||
          !Array.isArray(body.fishCountResults) ||
          !Array.isArray(body.results) ||
          body.results.length !== expected.length ||
          !expected.every((t) =>
            body.results.some((r: { runId: string; riverId: string }) =>
              r.runId === t.run.runId && r.riverId === t.river.riverId
            )
          )
        ) throw new Error("Incomplete refresh");
        failedCount += body.failedCount;
        results.push(...body.results);
        fishCountResults.push(...body.fishCountResults);
      } catch {
        console.error("[river-run] refresh batch failed", batch);
        failedCount += expected.length;
        for (const { river, run } of expected) {
          results.push({
            riverId: river.riverId,
            runId: run.runId,
            error: "refresh_failed",
          });
        }
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return {
    targetCount: targets.length,
    incompleteScoreCount:
      results.filter((r) =>
        Array.isArray(r.missingScores) && r.missingScores.length > 0
      ).length,
    failedCount,
    results,
    fishCountResults,
    fishCountSourceCount: fishCountResults.length,
  };
}
