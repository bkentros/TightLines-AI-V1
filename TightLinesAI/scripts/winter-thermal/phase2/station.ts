// Sensitivity study only. The location and water values come from the Niles
// review. Weather, observation time and quality flag are simulated controls.
// Daily means are never accepted as live instantaneous readings.
import { strict as assert } from "node:assert";
import { packet, sample, withWater } from "./controls.ts";
import {
  runHowFishingReport as report,
  runHowFishingScoreOnly as fast,
} from "./surface.ts";
import { evidence } from "./water.ts";
const input = await Deno.readTextFile(
  new URL(
    "../../../docs/audits/river-run-st-joseph-winter-steelhead-activity-review-100.csv",
    import.meta.url,
  ),
);
const [header, ...rows] = input.trim().split(/\r?\n/);
assert(
  header.startsWith("date,stage,daily_score,daily_label,temp_f,flow_cfs,"),
);
assert.equal(rows.length, 100);
const scores = rows.map((line) => {
  const [date, , , , temperature, flow] = line.split(",", 7);
  const p = packet(Number(temperature), Number(flow));
  p.readings = p.readings.slice(0, 1);
  const q = sample(true, 44, 44);
  q.environment.cloud_cover_pct = 90;
  q.environment.pressure_history_mb = Array.from(
    { length: 48 },
    (_, i) => 1015 - .08 * i,
  );
  const air = fast(q);
  withWater(p, q);
  const g = evidence(q);
  assert(g?.water && g?.flow && !g.stable);
  const r = report(q);
  assert.equal(r.score, fast(q));
  if (g.disrupted || g.water.value <= 33.5) assert(r.score <= 64);
  return {
    date,
    temperature: g.water.value,
    flow: g.flow.value,
    air,
    score: r.score,
  };
});
const avg = (v: number[]) =>
  (v.reduce((s, x) => s + x, 0) / v.length / 10).toFixed(2);
console.log("## Niles sensor sensitivity check\n");
console.log(
  "The same simulated January weather was used for all 100 archived water pairs. There was no prior reading. These are controlled estimates, not historical catch results.\n",
);
console.log(
  "| Group | Cases | Air only | With water | Maximum with water |\n|---|---:|---:|---:|---:|",
);
for (
  const [title, data] of [["All", scores], [
    "Water ≤33.5°F",
    scores.filter((x) => x.temperature <= 33.5),
  ], ["Discharge >5,100 cfs", scores.filter((x) => x.flow > 5100)]] as const
) {
  assert(data.length > 0);
  console.log(
    `| ${title} | ${data.length} | ${avg(data.map((x) => x.air))} | ${
      avg(data.map((x) => x.score))
    } | ${Math.max(...data.map((x) => x.score)) / 10} |`,
  );
}
