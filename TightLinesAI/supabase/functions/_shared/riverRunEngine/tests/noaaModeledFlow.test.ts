import { assertEquals } from "jsr:@std/assert";
import { BETSIE_NOAA_REACHES } from "../config/noaaModeledReaches.ts";
import {
  BETSIE_FALL_STEELHEAD_RUN_PROFILE,
  BETSIE_WINTER_STEELHEAD_RUN_PROFILE,
} from "../config/runs.ts";
import {
  modeledRiseAt,
  parseNoaaFlowSeries,
  readNoaaModeledConditions,
  summarizeNoaaFlow,
} from "../data/noaaModeledFlow.ts";

const HOUR_MS = 3_600_000;
const NOW = new Date("2026-09-17T19:00:00Z");
const [lower, upper] = BETSIE_NOAA_REACHES;

function series(now: Date, flow: (hoursAgo: number) => number) {
  return new Map(Array.from({ length: 27 }, (_, hour) => [
    now.getTime() - hour * HOUR_MS,
    flow(hour),
  ]));
}

function payload(reachId: number, flows: Map<number, number>) {
  const data = [...flows].map(([time, flow]) => ({
    validTime: new Date(time).toISOString().replace(".000Z", "Z"),
    flow,
  }));
  return {
    reach: { reachId },
    analysisAssimilation: { series: { units: "ft³/s", data } },
  };
}

Deno.test("NOAA flow uses reach and month and exposes the same range and trend facts as Gauge Read", () => {
  const flows = series(NOW, (hour) => hour < 8 ? 135 : 95);
  const flowRead = summarizeNoaaFlow(lower.monthlyBaselines, flows, NOW);
  assertEquals(flowRead, {
    asOf: NOW.toISOString(),
    estimatedCfs: 135,
    seasonalLabel: "Above typical",
    trend: "Rising",
    typicalRangeCfs: [90.05, 108.06],
    changeCfs: 40,
    percentChange: 100 * 40 / 95,
  });
  assertEquals(
    summarizeNoaaFlow(lower.monthlyBaselines, series(NOW, () => 100), NOW)
      .seasonalLabel,
    "Near typical",
  );
  assertEquals(
    summarizeNoaaFlow(upper.monthlyBaselines, series(NOW, () => 100), NOW)
      .seasonalLabel,
    "Above typical",
  );
  const winter = new Date("2027-01-17T19:00:00Z");
  assertEquals(
    summarizeNoaaFlow(lower.monthlyBaselines, series(winter, () => 100), winter)
      .seasonalLabel,
    "Below typical",
  );
});

Deno.test("NOAA Push rejects a spike, a spent pulse, steady high flow and one-sided thresholds", () => {
  for (
    const flow of [
      (hour: number) => hour === 0 ? 300 : 100,
      (hour: number) => hour > 5 && hour < 12 ? 300 : 100,
      () => 300,
      (hour: number) => hour < 5 ? 330 : 300, // CFS clears the threshold, percentage does not.
      (hour: number) => hour < 5 ? 30 : 20, // Percentage clears the threshold, CFS does not.
    ]
  ) {
    assertEquals(
      modeledRiseAt(
        lower.monthlyBaselines,
        series(NOW, flow),
        NOW.getTime(),
        () => true,
      ),
      false,
    );
  }
  const fall = series(NOW, (hour) => hour < 6 ? 100 : 200);
  assertEquals(
    summarizeNoaaFlow(lower.monthlyBaselines, fall, NOW).trend,
    "Falling",
  );
  assertEquals(
    modeledRiseAt(lower.monthlyBaselines, fall, NOW.getTime(), () => true),
    false,
  );
  const spentPulse = series(NOW, (hour) => hour > 5 && hour < 12 ? 300 : 100);
  assertEquals(
    summarizeNoaaFlow(lower.monthlyBaselines, spentPulse, NOW).trend,
    "Variable",
  );
});

Deno.test("NOAA distinguishes missing change history from a valid read and rejects stale or future data", () => {
  const flows = series(NOW, (hour) => hour < 8 ? 135 : 95);
  flows.set(NOW.getTime() + HOUR_MS, 2000);
  flows.delete(NOW.getTime() - 12 * HOUR_MS);
  assertEquals(summarizeNoaaFlow(lower.monthlyBaselines, flows, NOW), {
    asOf: NOW.toISOString(),
    estimatedCfs: 135,
    seasonalLabel: "Above typical",
    trend: null,
    typicalRangeCfs: [90.05, 108.06],
    changeCfs: null,
    percentChange: null,
  });
  assertEquals(
    summarizeNoaaFlow(
      lower.monthlyBaselines,
      new Map([[NOW.getTime(), 100]]),
      new Date(NOW.getTime() + 7 * HOUR_MS),
    ),
    {
      asOf: null,
      estimatedCfs: null,
      seasonalLabel: null,
      trend: null,
      typicalRangeCfs: null,
      changeCfs: null,
      percentChange: null,
    },
  );
  const zero = series(NOW, (hour) => hour < 8 ? 100 : 0);
  assertEquals(
    modeledRiseAt(lower.monthlyBaselines, zero, NOW.getTime(), () => true),
    null,
  );
});

Deno.test("NOAA uses both gauged Push lookbacks, and expires a retained rise after 48 hours", () => {
  const samples = (flow: (hour: number) => number, length = 80) =>
    new Map(
      Array.from(
        { length },
        (_, hour) => [NOW.getTime() - hour * HOUR_MS, flow(hour)],
      ),
    );
  const twelveOnly = samples((hour) => hour < 4 ? 200 : 100, 16);
  const twentyFourOnly = samples((hour) => hour < 16 ? 200 : 100);
  const expired = samples((hour) => hour < 55 ? 200 : 100);
  const gap = samples(() => 100);
  gap.delete(NOW.getTime() - 6 * HOUR_MS);
  for (
    const [flow, expected] of [[twelveOnly, true], [twentyFourOnly, true], [
      expired,
      false,
    ], [gap, null]] as const
  ) {
    assertEquals(
      modeledRiseAt(lower.monthlyBaselines, flow, NOW.getTime(), () => true),
      expected,
    );
  }
  assertEquals(
    modeledRiseAt(
      lower.monthlyBaselines,
      twelveOnly,
      NOW.getTime(),
      () => false,
    ),
    false,
  );
});

Deno.test("NOAA provider accepts only matched reach analysis in CFS", () => {
  const report = payload(lower.modelReachId, series(NOW, () => 100));
  const analysis = report.analysisAssimilation.series;
  assertEquals(parseNoaaFlowSeries(report, lower.modelReachId).size, 27);
  assertEquals(parseNoaaFlowSeries(report, upper.modelReachId).size, 0);
  assertEquals(
    parseNoaaFlowSeries({
      ...report,
      analysisAssimilation: { series: { ...analysis, units: "m³/s" } },
    }, lower.modelReachId).size,
    0,
  );
  assertEquals(
    parseNoaaFlowSeries({
      reach: report.reach,
      shortRange: { series: analysis },
    }, lower.modelReachId).size,
    0,
  );
  analysis.data.push({ ...analysis.data[0], flow: 110 });
  assertEquals(
    parseNoaaFlowSeries(report, lower.modelReachId).has(NOW.getTime()),
    false,
  );
});

Deno.test("NOAA Push respects fall monitoring, the winter handoff, and partial feed failure", async () => {
  for (
    const [run, time, expected] of [
      [BETSIE_FALL_STEELHEAD_RUN_PROFILE, "2026-08-10T18:00:00Z", [
        "outside_window",
        "outside_window",
      ]],
      [BETSIE_FALL_STEELHEAD_RUN_PROFILE, "2026-12-18T18:00:00Z", [
        "outside_window",
        "outside_window",
      ]],
      [BETSIE_WINTER_STEELHEAD_RUN_PROFILE, "2026-12-17T18:00:00Z", [
        "outside_window",
        "outside_window",
      ]],
      [BETSIE_WINTER_STEELHEAD_RUN_PROFILE, "2026-12-18T18:00:00Z", [
        "fresh_flow_rise",
        "unavailable",
      ]],
    ] as const
  ) {
    const now = new Date(time);
    const result = await readNoaaModeledConditions({
      reaches: BETSIE_NOAA_REACHES,
      run,
      timezone: "America/Detroit",
      now,
      localDate: time.slice(0, 10),
      refreshSlot: "12:00",
      fetchFn: (url) =>
        String(url).includes(String(lower.modelReachId))
          ? Promise.resolve(
            Response.json(payload(
              lower.modelReachId,
              series(now, (hour) => hour < 6 ? 300 : 100),
            )),
          )
          : Promise.reject(new TypeError("provider offline")),
    });
    assertEquals(result.reaches.map((reach) => reach.pushState), [...expected]);
    assertEquals(result.reaches.map((reach) => reach.estimatedCfs), [
      300,
      null,
    ]);
  }
});

Deno.test("NOAA archive fills the existing 24 local slots without future model revisions", async () => {
  const now = new Date("2026-09-17T23:30:00Z");
  const cutoff = Date.parse("2026-09-17T20:00:00Z");
  const archive = BETSIE_NOAA_REACHES.flatMap(({ modelReachId }) =>
    Array.from({ length: 115 }, (_, hour) => {
      const date = new Date(cutoff - hour * HOUR_MS).toISOString();
      return {
        nwm_feature_id: modelReachId,
        configuration: "analysis_assim",
        reference_datetime: date,
        units: "CMS",
        data_type: "streamflow",
        forecast: [{
          member_id: 1,
          timeseries: [{ valid_datetime: date, value: hour < 4 ? 8 : 3 }],
        }],
      };
    })
  );
  // This later run revises a prior hourly value. It is ineligible at the cutoff.
  const invalidRevision = {
    ...archive[0],
    reference_datetime: new Date(cutoff + HOUR_MS).toISOString(),
    forecast: [{
      member_id: 1,
      timeseries: Array.from({ length: 4 }, (_, hour) => ({
        valid_datetime: new Date(cutoff - hour * HOUR_MS).toISOString(),
        value: 3,
      })),
    }],
  };
  const result = await readNoaaModeledConditions({
    reaches: BETSIE_NOAA_REACHES,
    run: BETSIE_FALL_STEELHEAD_RUN_PROFILE,
    timezone: "America/Detroit",
    now,
    localDate: "2026-09-17",
    refreshSlot: "16:00",
    fetchFn: (url) =>
      String(url).includes("/nwm/")
        ? Promise.resolve(Response.json([...archive, invalidRevision]))
        : String(url).includes(String(lower.modelReachId))
        ? Promise.resolve(
          Response.json(
            payload(
              lower.modelReachId,
              series(new Date(cutoff - HOUR_MS), () => 100),
            ),
          ),
        )
        : Promise.resolve(new Response(null, { status: 503 })),
  });
  const reads = result.pushHistory.recentWindowReads;
  assertEquals(reads.length, 24);
  assertEquals(reads.at(-1)?.conditionRefreshAt, "2026-09-17T20:00:00.000Z");
  assertEquals(reads.at(-1)?.startTime, "12:00");
  assertEquals(reads.at(-1)?.endTime, "16:00");
  assertEquals(reads.at(-2)?.label, "Neutral");
  assertEquals(reads.at(-1)?.label, "Possible");
  assertEquals(result.reaches.map((reach) => reach.estimatedCfs), [106, 283]);
  assertEquals(reads[0].status, "missing");
});

Deno.test("NOAA Gauge Read falls back to fresh archived analysis outside the Push season", async () => {
  const now = new Date("2026-08-10T18:00:00Z");
  const hour = "2026-08-10T17:00:00Z";
  const result = await readNoaaModeledConditions({
    reaches: BETSIE_NOAA_REACHES,
    run: BETSIE_FALL_STEELHEAD_RUN_PROFILE,
    timezone: "America/Detroit",
    now,
    localDate: "2026-08-10",
    refreshSlot: "12:00",
    fetchFn: (url) =>
      String(url).includes("/nwm/")
        ? Promise.resolve(Response.json([{
          nwm_feature_id: lower.modelReachId,
          configuration: "analysis_assim",
          reference_datetime: hour,
          units: "CMS",
          data_type: "streamflow",
          forecast: [{
            member_id: 1,
            timeseries: [{ valid_datetime: hour, value: 3 }],
          }],
        }]))
        : Promise.resolve(new Response(null, { status: 503 })),
  });
  assertEquals(result.reaches.map((reach) => reach.estimatedCfs), [106, null]);
  assertEquals(result.reaches.map((reach) => reach.pushState), [
    "outside_window",
    "outside_window",
  ]);
  assertEquals(result.pushHistory.status, "not_started");
});
