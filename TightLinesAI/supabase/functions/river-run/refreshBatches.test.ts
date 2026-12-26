import { assertEquals } from "jsr:@std/assert";
import { refreshBatches } from "./refreshBatches.ts";
const targets = Array.from(
  { length: 84 },
  (_, i) => ({ river: { riverId: String(i % 27) }, run: { runId: String(i) } }),
);
function success(ids: string[]) {
  return Response.json({
    failedCount: 0,
    fishCountResults: ids.includes("2") ? [{}] : [],
    results: targets.filter((t) => ids.includes(t.river.riverId)).map((t) => ({
      ...t.river,
      ...t.run,
    })),
  });
}
Deno.test("protected refresh keeps rivers together and bounds workers", async () => {
  let active = 0, peak = 0;
  const seen: string[] = [];
  const result = await refreshBatches(targets, async (ids) => {
    seen.push(...ids);
    peak = Math.max(++active, peak);
    await Promise.resolve();
    active--;
    return success(ids);
  });
  assertEquals(peak, 3);
  assertEquals(seen.length, 27);
  assertEquals(new Set(seen).size, 27);
  assertEquals(result.failedCount, 0);
  assertEquals(result.fishCountSourceCount, 1);
  assertEquals(new Set(result.results.map((r) => r.runId)).size, 84);
});
Deno.test("transport and incomplete results fail visibly and other rivers continue", async () => {
  const result = await refreshBatches(targets, async (ids) => {
    if (ids.includes("0")) throw Error();
    if (ids.includes("4")) return success([]);
    return success(ids);
  });
  assertEquals(result.failedCount, 21);
  assertEquals(result.results.length, 84);
});
