import { assertEquals } from "jsr:@std/assert";
import { sharedObservations } from "./scoreRecovery.ts";
const url =
  "https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?parameter_code=00060";
Deno.test("shared requests deduplicate concurrent and later reads without crossing metrics or batches", async () => {
  let calls = 0;
  const fetchFn = async () => Response.json({ id: ++calls });
  const read = sharedObservations(fetchFn);
  const rows = await Promise.all([read(url), read(url)]);
  assertEquals(await Promise.all(rows.map((r) => r.json())), [{ id: 1 }, {
    id: 1,
  }]);
  assertEquals(await (await read(url)).json(), { id: 1 });
  assertEquals(await (await read(url.replace("00060", "00065"))).json(), {
    id: 2,
  });
  assertEquals(await (await sharedObservations(fetchFn)(url)).json(), {
    id: 3,
  });
});
Deno.test("provider transient failures are evicted but a rate limit suppresses duplicate calls", async () => {
  let calls = 0;
  const read = sharedObservations(async () =>
    new Response(null, { status: ++calls === 1 ? 503 : 429 })
  );
  for (let i = 0; i < 4; i++) assertEquals((await read(url)).ok, false);
  assertEquals(calls, 2);
});
