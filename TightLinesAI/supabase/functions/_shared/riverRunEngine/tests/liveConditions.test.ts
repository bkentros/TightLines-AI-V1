import { assert, assertEquals } from "jsr:@std/assert";
import {
  BETSIE_RIVER_PROFILE,
  BIG_MANISTEE_RIVER_PROFILE,
  buildRiverLiveConditions,
  GRAND_RIVER_PROFILE,
  mergeRecentLiveConditionFallbacks,
  type NormalizedGaugeObservation,
  type NormalizedTurbidityObservation,
  type NormalizedWaterTemperatureObservation,
  NORTH_UMPQUA_RIVER_PROFILE,
  type RiverLiveSeasonalContext,
  type SupabaseLikeClient,
} from "../index.ts";

const seasonalContext: RiverLiveSeasonalContext = {
  average: 1000,
  p10: 800,
  p25: 900,
  median: 1000,
  p75: 1100,
  p90: 1200,
  historicalYears: 29,
  sampleCount: 203,
  availableWindowDays: 7,
  windowRadiusDays: 3,
  windowStartMonthDay: "08-21",
  windowEndMonthDay: "08-27",
  recordKind: "long_term",
  baselineVersion: "test-baseline",
  source: "usgs_statistics",
};

Deno.test("river live conditions expose all accepted metrics, averages, and bounded 24-hour trends", async () => {
  const conditions = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: BIG_MANISTEE_RIVER_PROFILE,
    localDate: "2026-08-24",
    refreshSlot: "08:00",
    refreshAtUtc: "2026-08-24T12:00:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
    gaugeObservations: gaugeObservations(),
    waterTemperatureObservationsBySource: {
      big_manistee_wellston_temperature: temperatureObservations(),
    },
    seasonalContextsByMetric: {
      flow_cfs: seasonalContext,
      gage_height_ft: null,
      water_temp_f: {
        ...seasonalContext,
        average: 58,
        p10: 50,
        p25: 54,
        median: 58,
        p75: 62,
        p90: 65,
      },
    },
  });

  assertEquals(conditions.status, "available");
  assertEquals(conditions.metrics.length, 3);
  const flow = conditions.metrics.find((metric) =>
    metric.metric === "flow_cfs"
  );
  const height = conditions.metrics.find((metric) =>
    metric.metric === "gage_height_ft"
  );
  const temperature = conditions.metrics.find((metric) =>
    metric.metric === "water_temp_f"
  );
  assert(flow && height && temperature);
  assertEquals(flow.value, 1250);
  assertEquals(flow.trend24h.delta, 250);
  assertEquals(flow.trend24h.percentDelta, 25);
  assertEquals(flow.seasonalContext?.comparisonLabel, "Much above normal");
  assertEquals(height.value, 5.2);
  assertEquals(height.trend24h.delta, .2);
  assertEquals(height.seasonalContext, undefined);
  assertEquals(temperature.value, 64);
  assertEquals(temperature.trend24h.delta, 5);
  assertEquals(temperature.trend24h.direction, "warming");
  assertEquals(
    temperature.seasonalContext?.comparisonLabel,
    "Warmer than average",
  );
  assertEquals(temperature.stationName.includes("Wellston"), true);
});

Deno.test("river live conditions add reach-labeled raw FNU without seasonal interpretation", async () => {
  const turbidity = (
    observedAt: string,
    turbidityFnu: number,
  ): NormalizedTurbidityObservation => ({
    provider: "USGS",
    sourceId: "grand_north_park_turbidity",
    siteId: "04118564",
    observedAt,
    turbidityFnu,
    approvalStatus: "Provisional",
    source: "usgs_continuous_values",
  });
  const conditions = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: GRAND_RIVER_PROFILE,
    localDate: "2026-09-09",
    refreshSlot: "08:00",
    refreshAtUtc: "2026-09-09T13:00:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
    gaugeObservations: [
      {
        provider: "USGS",
        siteId: "04119000",
        observedAt: "2026-09-09T12:45:00Z",
        flow_cfs: 2_100,
        gage_height_ft: 4.8,
        source: "usgs_continuous_values",
      },
    ],
    waterTemperatureObservationsBySource: {
      grand_north_park_temperature: [{
        provider: "USGS",
        sourceId: "grand_north_park_temperature",
        siteId: "04118564",
        observedAt: "2026-09-09T12:45:00Z",
        waterTempF: 68.2,
        source: "usgs_continuous_values",
      }],
    },
    turbidityObservationsBySource: {
      grand_north_park_turbidity: [
        turbidity("2026-09-08T12:45:00Z", 2.1),
        turbidity("2026-09-09T12:45:00Z", 3.4),
      ],
    },
    seasonalContextsByMetric: {
      flow_cfs: null,
      gage_height_ft: null,
      water_temp_f: null,
      turbidity_fnu: null,
    },
  });

  const metric = conditions.metrics.find((candidate) =>
    candidate.metric === "turbidity_fnu"
  );
  assert(metric);
  assertEquals(metric.label, "Downtown Turbidity");
  assertEquals(metric.value, 3.4);
  assertEquals(metric.unit, "FNU");
  assertEquals(metric.trend24h.delta, 1.3);
  assertEquals(metric.trend24h.direction, "increasing");
  assertEquals(metric.seasonalContext, undefined);
  assertEquals(conditions.dataVersion, "river-live-conditions-v7");
});

Deno.test("river live conditions suppress readings older than 24 hours", async () => {
  const conditions = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: BIG_MANISTEE_RIVER_PROFILE,
    localDate: "2026-08-27",
    refreshSlot: "08:00",
    refreshAtUtc: "2026-08-27T12:00:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
    gaugeObservations: gaugeObservations(),
    waterTemperatureObservationsBySource: {
      big_manistee_wellston_temperature: temperatureObservations(),
    },
    seasonalContextsByMetric: {
      flow_cfs: seasonalContext,
      gage_height_ft: null,
      water_temp_f: seasonalContext,
    },
  });
  assertEquals(conditions.status, "unavailable");
  assert(conditions.metrics.every((metric) => metric.value == null));
  assert(
    conditions.metrics.every((metric) => metric.freshness === "older_than_24h"),
  );
});

Deno.test("transient provider gaps reuse only recent measurements with recalculated freshness", async () => {
  const recent = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: NORTH_UMPQUA_RIVER_PROFILE,
    localDate: "2026-10-01",
    refreshSlot: "03:00",
    refreshAtUtc: "2026-10-01T10:45:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
    gaugeObservations: [{
      provider: "USGS",
      siteId: "14319500",
      observedAt: "2026-10-01T10:30:00Z",
      flow_cfs: 736,
      gage_height_ft: 1.79,
      approvalStatus: "Provisional",
      source: "usgs_continuous_values",
    }],
    waterTemperatureObservationsBySource: {
      north_umpqua_winchester_temperature: [{
        provider: "USGS",
        sourceId: "north_umpqua_winchester_temperature",
        siteId: "14319500",
        observedAt: "2026-10-01T10:30:00Z",
        waterTempF: 60.98,
        approvalStatus: "Provisional",
        source: "usgs_continuous_values",
      }],
    },
    seasonalContextsByMetric: {
      flow_cfs: null,
      gage_height_ft: null,
      water_temp_f: null,
    },
  });
  const current = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: NORTH_UMPQUA_RIVER_PROFILE,
    localDate: "2026-10-01",
    refreshSlot: "06:00",
    refreshAtUtc: "2026-10-01T13:00:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
    gaugeObservations: [],
    waterTemperatureObservationsBySource: {},
    seasonalContextsByMetric: {
      flow_cfs: null,
      gage_height_ft: null,
      water_temp_f: null,
    },
  });

  const recovered = mergeRecentLiveConditionFallbacks({
    current,
    recent: [recent],
    river: NORTH_UMPQUA_RIVER_PROFILE,
    refreshAtUtc: current.refreshedAt,
  });
  assertEquals(recovered.status, "available");
  assertEquals(recovered.metrics.map((metric) => metric.value), [
    736,
    1.79,
    60.98,
  ]);
  assert(
    recovered.metrics.every((metric) => metric.freshness === "delayed"),
  );

  const iced = structuredClone(recent);
  Object.assign(iced.metrics[0], { value: 0, qualifier: "ICE" });
  const partial = mergeRecentLiveConditionFallbacks({
    current,
    recent: [iced],
    river: NORTH_UMPQUA_RIVER_PROFILE,
    refreshAtUtc: current.refreshedAt,
  });
  assertEquals(partial.metrics.map((m) => m.value), [null, 1.79, 60.98]);

  const expired = mergeRecentLiveConditionFallbacks({
    current: {
      ...current,
      refreshedAt: "2026-10-02T13:00:00Z",
      localDate: "2026-10-02",
    },
    recent: [recent],
    river: NORTH_UMPQUA_RIVER_PROFILE,
    refreshAtUtc: "2026-10-02T13:00:00Z",
  });
  assertEquals(expired.status, "unavailable");
  assert(expired.metrics.every((metric) => metric.value == null));

  const unknownSource = mergeRecentLiveConditionFallbacks({
    current,
    recent: [{
      ...recent,
      metrics: recent.metrics.map((metric) => ({
        ...metric,
        sourceId: `retired_${metric.sourceId}`,
      })),
    }],
    river: NORTH_UMPQUA_RIVER_PROFILE,
    refreshAtUtc: current.refreshedAt,
  });
  assertEquals(unknownSource.status, "unavailable");
  assert(unknownSource.metrics.every((metric) => metric.value == null));
});

Deno.test("a river without accepted sensors returns an honest empty state", async () => {
  const conditions = await buildRiverLiveConditions({
    client: {} as SupabaseLikeClient,
    river: BETSIE_RIVER_PROFILE,
    localDate: "2026-08-24",
    refreshSlot: "08:00",
    refreshAtUtc: "2026-08-24T12:00:00Z",
    fetchFn: () => {
      throw new Error("provider should not be called");
    },
  });
  assertEquals(conditions.status, "unavailable");
  assertEquals(conditions.metrics, []);
  assert(conditions.limitation.includes("No sufficiently accurate"));
});

function gaugeObservations(): NormalizedGaugeObservation[] {
  return [
    {
      provider: "USGS",
      siteId: "04125550",
      observedAt: "2026-08-23T11:00:00Z",
      flow_cfs: 1000,
      gage_height_ft: 5,
      approvalStatus: "Provisional",
      source: "usgs_continuous_values",
    },
    {
      provider: "USGS",
      siteId: "04125550",
      observedAt: "2026-08-24T11:00:00Z",
      flow_cfs: 1250,
      gage_height_ft: 5.2,
      approvalStatus: "Provisional",
      source: "usgs_continuous_values",
    },
  ];
}

function temperatureObservations(): NormalizedWaterTemperatureObservation[] {
  return [
    temperatureObservation("2026-08-21T11:00:00Z", 55),
    temperatureObservation("2026-08-23T09:00:00Z", 58),
    temperatureObservation("2026-08-23T11:00:00Z", 60),
    temperatureObservation("2026-08-24T11:00:00Z", 64),
  ];
}

function temperatureObservation(
  observedAt: string,
  waterTempF: number,
): NormalizedWaterTemperatureObservation {
  return {
    sourceId: "big_manistee_wellston_temperature",
    provider: "USGS",
    siteId: "04125550",
    observedAt,
    waterTempF,
    approvalStatus: "Provisional",
    source: "usgs_continuous_values",
  };
}
