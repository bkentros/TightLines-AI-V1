import { assert, assertEquals, assertMatch } from "jsr:@std/assert";
import {
  handleRiverRunRequest as handleRiverRunRequestBase,
  type RiverRunHandlerDeps,
} from "./index.ts";
import {
  addDays,
  type AuditedObservedRiverRunProfile,
  type AuditedRiverRunProfile,
  BETSIE_FALL_CHINOOK_RUN_PROFILE,
  BETSIE_FALL_COHO_RUN_PROFILE,
  BETSIE_FALL_STEELHEAD_RUN_PROFILE,
  BETSIE_RIVER_PROFILE,
  buildConditionRefresh,
  buildDailySnapshot,
  type NormalizedGaugeObservation,
  PERE_MARQUETTE_CONFIGURATION_DOCUMENT,
  PERE_MARQUETTE_FALL_CHINOOK_RUN_PROFILE,
  PERE_MARQUETTE_FALL_STEELHEAD_RUN_PROFILE,
  PERE_MARQUETTE_RIVER_PROFILE,
  resolveActiveRunWindow,
  RIVER_RUN_RIVER_PROFILES,
  RIVER_RUN_RUN_PROFILES,
  type RiverRunConditionRefreshRow,
  type RiverRunDailySnapshotRow,
  serializeConditionRefresh,
  serializeDailySnapshot,
  type SupabaseLikeClient,
  WISCONSIN_WINTER_PASS1_DECISIONS,
} from "../_shared/riverRunEngine/index.ts";
import { RIVER_RUN_NOAA_MODELED_REACHES } from "../_shared/riverRunEngine/config/noaaModeledReaches.ts";

class MockQuery {
  filters: Record<string, unknown> = {};
  ranges: Array<{ column: string; op: "gte" | "lte"; value: unknown }> = [];
  orderColumn: string | null = null;
  orderAscending = true;
  limitCount: number | null = null;
  private upsertedRow: Record<string, unknown> | null = null;
  private updatedValues: Record<string, unknown> | null = null;

  constructor(
    private readonly client: MockClient,
    private readonly tableName: string,
  ) {}

  select(): MockQuery {
    return this;
  }

  upsert(
    row: Record<string, unknown>,
    options?: { onConflict?: string },
  ): MockQuery {
    this.upsertedRow = row;
    this.client.upserts.push({ table: this.tableName, row, options });
    this.client.rows[this.tableName] ??= [];
    this.client.rows[this.tableName].push(row);
    return this;
  }

  update(values: Record<string, unknown>): MockQuery {
    this.updatedValues = values;
    return this;
  }

  eq(column: string, value: unknown): MockQuery {
    this.filters[column] = value;
    this.client.filters.push({
      table: this.tableName,
      column,
      value,
      op: "eq",
    });
    return this;
  }

  is(column: string, value: unknown): MockQuery {
    return this.eq(column, value);
  }

  gte(column: string, value: unknown): MockQuery {
    this.ranges.push({ column, op: "gte", value });
    this.client.filters.push({
      table: this.tableName,
      column,
      value,
      op: "gte",
    });
    return this;
  }

  lte(column: string, value: unknown): MockQuery {
    this.ranges.push({ column, op: "lte", value });
    this.client.filters.push({
      table: this.tableName,
      column,
      value,
      op: "lte",
    });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): MockQuery {
    this.orderColumn = column;
    this.orderAscending = options?.ascending !== false;
    return this;
  }

  limit(count: number): MockQuery {
    this.limitCount = count;
    return this;
  }

  maybeSingle(): Promise<
    {
      data: Record<string, unknown> | null;
      error: { message: string } | null;
    }
  > {
    if (
      this.client.historyReadError &&
      this.ranges.some((range) => range.column === "push->score")
    ) {
      return Promise.resolve({
        data: null,
        error: { message: "history offline" },
      });
    }
    const matched = this.matchingRows()[0] ?? null;
    if (matched && this.updatedValues) {
      Object.assign(matched, this.updatedValues);
    }
    return Promise.resolve({
      data: this.upsertedRow ?? matched,
      error: null,
    });
  }

  then<
    TResult1 = {
      data: Record<string, unknown>[];
      error: { message: string } | null;
    },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((
        value: {
          data: Record<string, unknown>[];
          error: { message: string } | null;
        },
      ) => TResult1 | PromiseLike<TResult1>)
      | null,
    _onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null,
  ): Promise<TResult1 | TResult2> {
    const isConditionHistory =
      this.tableName === "river_run_condition_refreshes";
    const isSupportiveHistory = this.ranges.some((range) =>
      range.column === "push->score"
    );
    const isRecentDailyHistory =
      this.ranges.some((range) => range.column === "local_date") &&
      !isSupportiveHistory &&
      !this.ranges.some((range) => range.column === "condition_refresh_at");
    const response = (this.client.historyReadError && isConditionHistory &&
        isSupportiveHistory) ||
        (this.client.recentHistoryReadError && isConditionHistory &&
          isRecentDailyHistory)
      ? {
        data: [],
        error: {
          message: isSupportiveHistory
            ? "history offline"
            : "recent history offline",
        },
      }
      : { data: this.matchingRows(), error: null };
    return Promise.resolve(response).then(onfulfilled ?? undefined);
  }

  private matchingRows(): Record<string, unknown>[] {
    const rows = this.client.rows[this.tableName] ?? [];
    const matches = rows.filter((row) =>
      Object.entries(this.filters).every(([column, value]) =>
        this.rowValue(row, column) === value
      ) &&
      this.ranges.every((range) => {
        const actual = this.rowValue(row, range.column);
        if (
          (typeof actual !== "string" && typeof actual !== "number") ||
          typeof actual !== typeof range.value
        ) {
          return false;
        }
        if (typeof actual === "number" && typeof range.value === "number") {
          return range.op === "gte"
            ? actual >= range.value
            : actual <= range.value;
        }
        if (typeof actual === "string" && typeof range.value === "string") {
          return range.op === "gte"
            ? actual >= range.value
            : actual <= range.value;
        }
        return false;
      })
    );
    if (this.orderColumn) {
      const column = this.orderColumn;
      matches.sort((a, b) => {
        const left = this.rowValue(a, column);
        const right = this.rowValue(b, column);
        const comparison = left === right
          ? 0
          : left == null
          ? -1
          : right == null
          ? 1
          : left < right
          ? -1
          : 1;
        return this.orderAscending ? comparison : -comparison;
      });
    }
    return this.limitCount == null
      ? matches
      : matches.slice(0, this.limitCount);
  }

  private rowValue(
    row: Record<string, unknown>,
    column: string,
  ): unknown {
    return column.replaceAll("->>", "->").split("->").reduce<unknown>(
      (value, part) => {
        if (!value || typeof value !== "object") return undefined;
        return (value as Record<string, unknown>)[part];
      },
      row,
    );
  }
}

class MockClient implements SupabaseLikeClient {
  rows: Record<string, Record<string, unknown>[]> = {};
  upserts: Array<{
    table: string;
    row: Record<string, unknown>;
    options?: { onConflict?: string };
  }> = [];
  filters: Array<
    { table: string; column: string; value: unknown; op: string }
  > = [];
  readonly historyReadError: boolean;
  readonly recentHistoryReadError: boolean;
  auth: {
    getUser: (
      token: string,
    ) => Promise<{
      data: { user: { id: string } | null };
      error: { message: string } | null;
    }>;
  };

  constructor(
    private readonly options: {
      validToken?: string;
      subscriptionTier?: "free" | "angler" | "master_angler";
      rateLimitAllowed?: boolean;
      historyReadError?: boolean;
      recentHistoryReadError?: boolean;
      email?: string;
      freeRiverRunTrial?: Partial<{
        usedAt: string | null;
        riverId: string | null;
        runId: string | null;
        presentationState: string | null;
        localDate: string | null;
        refreshSlot: string | null;
        engineVersion: string | null;
        configVersion: string | null;
      }>;
    } = {},
  ) {
    this.rows.profiles = [{
      id: "user-1",
      subscription_tier: options.subscriptionTier ?? "angler",
      free_recommender_trial_used_at: null,
      free_water_read_trial_used_at: null,
      free_today_bite_full_used_at: null,
      free_river_run_trial_used_at: options.freeRiverRunTrial?.usedAt ?? null,
      free_river_run_trial_river_id: options.freeRiverRunTrial?.riverId ?? null,
      free_river_run_trial_run_id: options.freeRiverRunTrial?.runId ?? null,
      free_river_run_trial_presentation_state:
        options.freeRiverRunTrial?.presentationState ?? null,
      free_river_run_trial_local_date: options.freeRiverRunTrial?.localDate ??
        null,
      free_river_run_trial_refresh_slot:
        options.freeRiverRunTrial?.refreshSlot ?? null,
      free_river_run_trial_engine_version:
        options.freeRiverRunTrial?.engineVersion ?? null,
      free_river_run_trial_config_version:
        options.freeRiverRunTrial?.configVersion ?? null,
    }];
    this.historyReadError = options.historyReadError === true;
    this.recentHistoryReadError = options.recentHistoryReadError === true;
    this.auth = {
      getUser: (token: string) =>
        Promise.resolve(
          token === (this.options.validToken ?? "valid-token")
            ? {
              data: {
                user: {
                  id: "user-1",
                  email: this.options.email ?? "angler@example.com",
                },
              },
              error: null,
            }
            : { data: { user: null }, error: { message: "invalid token" } },
        ),
    };
  }

  from(table: string): MockQuery {
    return new MockQuery(this, table);
  }

  rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ data: Record<string, unknown>; error: null }> {
    assertEquals(name, "consume_app_feature_rate_limit");
    assertEquals(args.in_feature, "river_run_snapshot");
    const allowed = this.options.rateLimitAllowed !== false;
    return Promise.resolve({
      data: {
        allowed,
        feature: "river_run_snapshot",
        window_seconds: args.in_window_seconds,
        max_requests: args.in_max_requests,
        request_count: allowed ? 1 : args.in_max_requests,
        remaining: allowed ? 59 : 0,
        reset_at: "2026-09-20T20:31:00.000Z",
        retry_after_seconds: 60,
      },
      error: null,
    });
  }
}

const enabledRun: AuditedObservedRiverRunProfile = {
  ...PERE_MARQUETTE_FALL_CHINOOK_RUN_PROFILE,
  publicAudit: { isEnabled: true },
};

const disabledRun: AuditedObservedRiverRunProfile = {
  ...PERE_MARQUETTE_FALL_CHINOOK_RUN_PROFILE,
  publicAudit: { isEnabled: false },
};

const enabledBetsieRun: AuditedRiverRunProfile = {
  ...BETSIE_FALL_CHINOOK_RUN_PROFILE,
  publicAudit: { isEnabled: true },
};

const enabledBetsieCohoRun: AuditedRiverRunProfile = {
  ...BETSIE_FALL_COHO_RUN_PROFILE,
  publicAudit: { isEnabled: true },
};

const enabledBetsieSteelheadRun: AuditedRiverRunProfile = {
  ...BETSIE_FALL_STEELHEAD_RUN_PROFILE,
  publicAudit: { isEnabled: true },
};

const gaugeObservation: NormalizedGaugeObservation = {
  provider: "USGS",
  siteId: "04122500",
  observedAt: "2026-09-20T19:30:00.000Z",
  flow_cfs: 600,
  source: "usgs_continuous_values",
};

const envData = {
  fetched_at: "2026-09-20T19:00:00.000Z",
  hourly_precipitation_in: Array.from({ length: 72 }, (_, index) => ({
    time_utc: new Date(
      Date.parse("2026-09-17T21:00:00.000Z") + index * 3600_000,
    )
      .toISOString(),
    value: 0,
  })),
};

const grandActivityWeatherData = {
  ...envData,
  weather_available: true,
  hourly_activity_weather: Array.from({ length: 24 }, (_, hour) => ({
    time_local: `2026-09-20T${String(hour).padStart(2, "0")}:00`,
    cloud_cover_pct: 55,
    shortwave_w_m2: hour >= 7 && hour < 20 ? 280 : 0,
    clear_sky_shortwave_w_m2: hour >= 7 && hour < 20 ? 600 : 0,
    precipitation_in: 0,
  })),
};

function handleRiverRunRequest(
  req: Request,
  deps: RiverRunHandlerDeps = {},
): Promise<Response> {
  return handleRiverRunRequestBase(req, {
    publicEnabled: true,
    releasedRunIds: "all",
    allowTestOverrides: true,
    waterTemperatureObservationsBySource: {},
    openMeteoApiKey: "test-open-meteo-key",
    openMeteoBaseUrl: "https://customer-api.open-meteo.com/v1/forecast",
    ...deps,
  });
}

function request(
  path: string,
  options: {
    token?: string | null;
    authorization?: string;
    method?: "GET" | "POST";
    internalKey?: string;
    clientCapabilities?: string;
  } = {},
): Request {
  const headers = new Headers();
  if (options.authorization) {
    headers.set("Authorization", options.authorization);
  }
  const token = options.token === undefined &&
      (path.startsWith("/snapshot") || path.startsWith("/review/"))
    ? "valid-token"
    : options.token;
  if (token) {
    headers.set("x-user-token", token);
  }
  if (options.internalKey) {
    headers.set("x-river-run-internal-key", options.internalKey);
  }
  if (options.clientCapabilities) {
    headers.set(
      "x-finfindr-river-run-capabilities",
      options.clientCapabilities,
    );
  }
  return new Request(`https://example.com/functions/v1/river-run${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

async function productionMichiganRunsAt(
  localDate: string,
): Promise<Set<string>> {
  return await productionRunsAt(localDate, "MI");
}

async function productionWisconsinRunsAt(
  localDate: string,
): Promise<Set<string>> {
  return await productionRunsAt(localDate, "WI");
}

async function productionRunsAt(
  localDate: string,
  stateCode: string,
): Promise<Set<string>> {
  const response = await handleRiverRunRequestBase(request("/rivers"), {
    publicEnabled: true,
    now: new Date(`${localDate}T17:00:00.000Z`),
  });
  assertEquals(response.status, 200);
  const body = await json(response);
  return new Set(
    body.states.flatMap(
      (state: {
        state: string;
        rivers: Array<{ runs: Array<{ runId: string }> }>;
      }) =>
        state.state === stateCode
          ? state.rivers.flatMap((river) => river.runs.map((run) => run.runId))
          : [],
    ),
  );
}

async function json(response: Response) {
  return await response.json();
}

function dailyRow(localDate = "2026-09-20"): RiverRunDailySnapshotRow {
  return serializeDailySnapshot({
    ...buildDailySnapshot({
      river: PERE_MARQUETTE_RIVER_PROFILE,
      run: enabledRun,
      localDate,
      conditionsEvidenceByDate: {},
      engineVersion: "test-engine",
      configVersion: "test-config",
    }),
    progressionSnapshotAt: `${localDate}T04:10:00.000Z`,
  });
}

function conditionRow(localDate = "2026-09-20"): RiverRunConditionRefreshRow {
  const daily = {
    ...buildDailySnapshot({
      river: PERE_MARQUETTE_RIVER_PROFILE,
      run: enabledRun,
      localDate,
      conditionsEvidenceByDate: {},
      engineVersion: "test-engine",
      configVersion: "test-config",
    }),
    progressionSnapshotAt: `${localDate}T04:10:00.000Z`,
  };
  return serializeConditionRefresh({
    ...buildConditionRefresh({
      dailySnapshot: daily,
      localDate,
      refreshSlot: "16:00",
      movementEngineId: "fall_cooling",
      pushRules: enabledRun.push,
      fishabilityBands: enabledRun.fishabilityBands,
      gaugeFreshness: "fresh",
      weatherFreshness: "fresh",
      waterTemperatureFreshness: "fresh",
      flowBand: "ideal",
      currentHydraulicValue: 600,
      hydraulicAbsoluteChange24h: 0,
      hydraulicPercentChange24h: 0,
      rainSignal: "dry",
      flowSignal: "stable",
      temperatureSignal: "cooling",
      temperatureSourceType: "same_gauge",
      waterTempF: 61,
      sourceMetrics: {
        gauge: {
          provider: "USGS",
          siteId: "04122500",
          primaryMetric: "flow_cfs",
          value: 600,
          band: "ideal",
          trend: "stable",
        },
        waterTemperature: {
          provider: "USGS",
          sourceId: "pm_maple_leaf_temperature",
          siteId: "04122200",
          waterTempF: 61,
          trend: "cooling",
          sourceType: "same_gauge",
        },
        conditionsWaterTemperature: {
          provider: "MONITOR_MY_WATERSHED",
          sourceId: "pm_m37_temperature",
          siteId: "PMTU37-1",
          seriesId: "3201",
          waterTempF: 61,
          trend: "cooling",
          sourceType: "nearby_gauge",
        },
      },
      engineVersion: "test-engine",
      configVersion: "test-config",
    }),
    conditionRefreshAt: `${localDate}T20:10:00.000Z`,
  });
}

function missingPushHistoryReads(
  throughDate: string,
  trackingStartDate = "2026-08-15",
) {
  const reads = [];
  for (
    let localDate = throughDate;
    localDate >= trackingStartDate && reads.length < 7;
    localDate = addDays(localDate, -1)
  ) {
    reads.push({
      localDate,
      status: "missing",
      score: null,
      label: "No recorded read",
    });
  }
  return reads;
}

Deno.test("GET /river-run/rivers returns the complete audited public catalog", async () => {
  const response = await handleRiverRunRequest(request("/rivers"), {
    now: new Date("2026-10-15T16:00:00Z"),
  });
  const body = await json(response);
  assertEquals(response.status, 200);
  const rivers = body.states.flatMap((state: { rivers: unknown[] }) =>
    state.rivers
  );
  const riverIds = rivers.map((river: { riverId: string }) => river.riverId);
  const runIds = rivers.flatMap(
    (river: { runs: Array<{ runId: string }> }) =>
      river.runs.map((run) => run.runId),
  );

  // St. Joseph is intentionally presented in both Michigan and Indiana.
  assertEquals(riverIds.length, 28);
  assertEquals(runIds.length, 86);
  assertEquals(new Set(riverIds).size, 27);
  assertEquals(new Set(runIds).size, 83);
  assertEquals(runIds.includes("kewaunee_river_fall_steelhead"), true);
  assertEquals(runIds.includes("manitowoc_fall_steelhead"), true);
  for (
    const riverId of [
      "grand",
      "platte",
      "white",
      "milwaukee",
      "sheboygan",
      "root",
      "bois_brule",
      "salmon_ny",
      "oak_orchard",
      "lower_genesee",
      "green",
      "puyallup",
      "cowlitz",
      "trail_creek",
      "kewaunee_river",
      "clackamas",
      "manitowoc",
      "oswego",
      "bear_creek_manistee",
      "rogue_mi",
      "umpqua_mainstem",
      "north_umpqua",
    ]
  ) {
    assertEquals(riverIds.includes(riverId), true);
  }
  for (
    const runId of [
      "grand_fall_chinook",
      "grand_fall_coho",
      "grand_fall_steelhead",
      "platte_fall_chinook",
      "platte_fall_coho",
      "platte_fall_steelhead",
      "white_fall_chinook",
      "white_fall_coho",
      "white_fall_steelhead",
      "big_manistee_fall_brown_trout",
      "milwaukee_fall_chinook",
      "milwaukee_fall_coho",
      "milwaukee_fall_steelhead",
      "milwaukee_fall_brown_trout",
      "sheboygan_fall_chinook",
      "sheboygan_fall_coho",
      "sheboygan_fall_steelhead",
      "sheboygan_fall_brown_trout",
      "root_fall_chinook",
      "root_fall_coho",
      "root_fall_steelhead",
      "root_fall_brown_trout",
      "bois_brule_fall_chinook",
      "bois_brule_fall_coho",
      "bois_brule_fall_steelhead",
      "bois_brule_fall_brown_trout",
      "salmon_ny_fall_chinook",
      "salmon_ny_fall_coho",
      "salmon_ny_fall_steelhead",
      "salmon_ny_fall_brown_trout",
      "oak_orchard_fall_chinook",
      "oak_orchard_fall_coho",
      "oak_orchard_fall_steelhead",
      "oak_orchard_fall_brown_trout",
      "lower_genesee_fall_chinook",
      "lower_genesee_fall_steelhead",
      "lower_genesee_fall_brown_trout",
      "bear_creek_manistee_fall_chinook",
      "bear_creek_manistee_fall_coho",
      "bear_creek_manistee_fall_steelhead",
      "rogue_mi_fall_chinook",
      "rogue_mi_fall_coho",
      "rogue_mi_fall_steelhead",
      "umpqua_mainstem_fall_chinook",
      "umpqua_mainstem_fall_coho",
      "north_umpqua_fall_coho",
    ]
  ) {
    assertEquals(runIds.includes(runId), true);
  }
});

Deno.test("runtime release gate can keep approved runs out of the live catalog", async () => {
  const releasedRunIds = [
    "pere_marquette_fall_chinook",
    "pere_marquette_fall_coho",
    "pere_marquette_fall_steelhead",
  ];
  const catalogResponse = await handleRiverRunRequestBase(request("/rivers"), {
    now: new Date("2026-10-15T16:00:00Z"),
    publicEnabled: true,
    releasedRunIds,
  });
  const catalog = await json(catalogResponse);
  const runIds = catalog.states.flatMap(
    (state: { rivers: Array<{ runs: Array<{ runId: string }> }> }) =>
      state.rivers.flatMap((river) => river.runs.map((run) => run.runId)),
  );
  assertEquals(catalogResponse.status, 200);
  assertEquals(runIds, releasedRunIds);

  const unreleased = await handleRiverRunRequestBase(
    request(
      "/snapshot?riverId=milwaukee&runId=milwaukee_fall_chinook&presentationState=WI",
    ),
    { publicEnabled: true, releasedRunIds },
  );
  assertEquals(unreleased.status, 404);
  assertEquals((await json(unreleased)).error, "river_run_not_found");
});

Deno.test("production defaults include the released Bear Creek, Rogue, and Umpqua runs", async () => {
  const response = await handleRiverRunRequestBase(request("/rivers"), {
    now: new Date("2026-10-15T16:00:00Z"),
    publicEnabled: true,
  });
  const body = await json(response);
  const rivers = body.states.flatMap((state: { rivers: unknown[] }) =>
    state.rivers
  );
  const runIds = rivers.flatMap(
    (river: { runs: Array<{ runId: string }> }) =>
      river.runs.map((run) => run.runId),
  );

  assertEquals(response.status, 200);
  assertEquals(rivers.length, 18);
  assertEquals(runIds.length, 56);
  assertEquals(new Set(runIds).size, 53);
  assertEquals(runIds.includes("big_manistee_fall_brown_trout"), false);
  for (
    const runId of [
      "bear_creek_manistee_fall_chinook",
      "bear_creek_manistee_fall_coho",
      "bear_creek_manistee_fall_steelhead",
      "rogue_mi_fall_chinook",
      "rogue_mi_fall_coho",
      "rogue_mi_fall_steelhead",
      "umpqua_mainstem_fall_chinook",
      "umpqua_mainstem_fall_coho",
      "north_umpqua_fall_coho",
    ]
  ) {
    assertEquals(runIds.includes(runId), true);
  }
  assertEquals(runIds.includes("milwaukee_fall_steelhead"), true);
  assertEquals(runIds.includes("manitowoc_fall_steelhead"), true);
});

Deno.test("production defaults release Wisconsin winter profiles but keep them hidden before activation", async () => {
  for (const river of WISCONSIN_WINTER_PASS1_DECISIONS) {
    for (const species of river.species) {
      const before = await handleRiverRunRequestBase(
        request(
          `/snapshot?riverId=${river.riverId}&runId=${species.futureRunId}&presentationState=WI`,
        ),
        {
          publicEnabled: true,
          now: new Date("2026-11-15T17:00:00.000Z"),
        },
      );
      assertEquals(before.status, 409, species.futureRunId);
      assertEquals((await json(before)).error, "river_run_season_inactive");
    }
  }
});

Deno.test("production catalog switches every Wisconsin Steelhead and Brown Trout pathway without overlap", async () => {
  for (const river of WISCONSIN_WINTER_PASS1_DECISIONS) {
    for (const species of river.species) {
      const year = species.activationMonthDay.startsWith("12-") ? 2026 : 2027;
      const activation = `${year}-${species.activationMonthDay}`;
      const prior = addDays(activation, -1);
      const priorRuns = await productionWisconsinRunsAt(prior);
      const activeRuns = await productionWisconsinRunsAt(activation);
      assertEquals(priorRuns.has(species.fallRunId), true, species.fallRunId);
      assertEquals(
        priorRuns.has(species.futureRunId),
        false,
        species.futureRunId,
      );
      assertEquals(activeRuns.has(species.fallRunId), false, species.fallRunId);
      assertEquals(
        activeRuns.has(species.futureRunId),
        true,
        species.futureRunId,
      );
    }
  }
});

Deno.test("production defaults expose all ten Michigan winter Steelhead pathways in season", async () => {
  const response = await handleRiverRunRequestBase(request("/rivers"), {
    publicEnabled: true,
    now: new Date("2027-01-20T17:00:00.000Z"),
  });
  const body = await json(response);
  const runIds = new Set<string>(
    body.states.flatMap(
      (state: {
        state: string;
        rivers: Array<{ runs: Array<{ runId: string }> }>;
      }) =>
        state.state === "MI"
          ? state.rivers.flatMap((river) => river.runs.map((run) => run.runId))
          : [],
    ),
  );
  const expected = [
    "pere_marquette_winter_steelhead",
    "big_manistee_winter_steelhead",
    "muskegon_winter_steelhead",
    "st_joseph_winter_steelhead",
    "grand_winter_steelhead",
    "betsie_winter_steelhead",
    "bear_creek_manistee_winter_steelhead",
    "rogue_mi_winter_steelhead",
    "platte_winter_steelhead",
    "white_winter_steelhead",
  ];

  assertEquals(response.status, 200);
  assertEquals(
    [...runIds].filter((runId) => runId.endsWith("winter_steelhead")).sort(),
    expected.sort(),
  );
  assertEquals(
    [...runIds].some((runId) => runId.endsWith("fall_steelhead")),
    false,
  );
});

Deno.test("production catalog switches every Michigan Steelhead pathway without overlap", async () => {
  const activations = new Map([
    ["pere_marquette", "2026-12-23"],
    ["big_manistee", "2026-12-23"],
    ["muskegon", "2026-12-23"],
    ["st_joseph", "2026-12-23"],
    ["grand", "2027-01-01"],
    ["betsie", "2026-12-18"],
    ["bear_creek_manistee", "2027-01-01"],
    ["rogue_mi", "2027-01-01"],
    ["platte", "2026-12-16"],
    ["white", "2026-12-29"],
  ]);

  for (const [riverId, activation] of activations) {
    const prior = addDays(activation, -1);
    const fallRunId = `${riverId}_fall_steelhead`;
    const winterRunId = `${riverId}_winter_steelhead`;
    const priorRuns = await productionMichiganRunsAt(prior);
    const activationRuns = await productionMichiganRunsAt(activation);
    assertEquals(priorRuns.has(fallRunId), true, `${riverId}/${prior}`);
    assertEquals(priorRuns.has(winterRunId), false, `${riverId}/${prior}`);
    assertEquals(
      activationRuns.has(fallRunId),
      false,
      `${riverId}/${activation}`,
    );
    assertEquals(
      activationRuns.has(winterRunId),
      true,
      `${riverId}/${activation}`,
    );
  }
});

Deno.test("database config source loads only the published validated document", async () => {
  const client = new MockClient();
  client.rows.river_run_config_revisions = [{
    config_key: "pere_marquette",
    revision: 1,
    status: "published",
    schema_version: "river-run-config-v1",
    config_version: "2026-07-27",
    movement_engine_version: "fall-cooling-v1",
    document: PERE_MARQUETTE_CONFIGURATION_DOCUMENT,
    evidence_notes: "Published PM fixture.",
    published_at: "2026-07-27T12:00:00.000Z",
  }];
  const response = await handleRiverRunRequest(request("/rivers"), {
    configSource: "database",
    createAdminClient: () => client,
  });
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(
    body.states[0].rivers[0].runs[0].runId,
    "pere_marquette_fall_chinook",
  );
  assert(
    client.filters.some((filter) =>
      filter.table === "river_run_config_revisions" &&
      filter.column === "status" &&
      filter.value === "published"
    ),
  );
});

Deno.test("GET /river-run/rivers hides PM with explicit disabled audit gate", async () => {
  const response = await handleRiverRunRequest(request("/rivers"), {
    runs: [disabledRun],
  });
  assertEquals(response.status, 200);
  assertEquals(await json(response), { states: [] });
});

Deno.test("public release gate hides catalog and snapshots by default", async () => {
  const catalog = await handleRiverRunRequestBase(request("/rivers"), {
    runs: [enabledRun],
    publicEnabled: false,
  });
  assertEquals(await json(catalog), { states: [] });

  const snapshot = await handleRiverRunRequestBase(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook",
    ),
    {
      runs: [enabledRun],
      publicEnabled: false,
    },
  );
  assertEquals(snapshot.status, 403);
  assertEquals((await json(snapshot)).error, "river_run_not_released");
});

Deno.test("owner-review snapshot rejects authenticated non-admin users", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI",
    ),
    { createAdminClient: () => new MockClient() },
  );
  assertEquals(response.status, 403);
  assertEquals((await json(response)).error, "river_run_review_forbidden");
});

const BETSIE_PILOT_CAPABILITY = "betsie-noaa-v1";

function noaaAnalysisResponse(
  reachId: string,
  now: Date,
  flow: (hoursAgo: number) => number | undefined,
) {
  return Response.json({
    reach: { reachId },
    analysisAssimilation: {
      series: {
        units: "ft³/s",
        data: Array.from({ length: 28 }, (_, hoursAgo) => ({
          validTime: new Date(now.getTime() - hoursAgo * 3_600_000)
            .toISOString().replace(".000Z", "Z"),
          flow: flow(hoursAgo),
        })),
      },
    },
  });
}

Deno.test("Betsie NOAA owner pilot covers both reaches and all four released runs", async () => {
  for (
    const [runId, reportTime, expected] of [
      ["betsie_fall_chinook", "2026-09-17T18:00:00Z", "possible_push"],
      ["betsie_fall_coho", "2026-10-01T18:00:00Z", "possible_push"],
      ["betsie_fall_steelhead", "2026-11-17T18:00:00Z", "possible_push"],
      ["betsie_winter_steelhead", "2027-01-10T18:00:00Z", "fresh_flow_rise"],
    ]
  ) {
    const now = new Date(reportTime);
    const client = new MockClient({ email: "brandonkentros@icloud.com" });
    const noaaCalls: string[] = [];
    const response = await handleRiverRunRequestBase(
      request(
        `/review/snapshot?riverId=betsie&runId=${runId}&presentationState=MI`,
        {
          clientCapabilities: BETSIE_PILOT_CAPABILITY,
        },
      ),
      {
        createAdminClient: () => client,
        now,
        weatherSnapshot: {},
        fetchFn: (input) => {
          const url = new URL(String(input));
          assertEquals(url.hostname, "api.water.noaa.gov");
          if (url.pathname.startsWith("/nwm/")) {
            assertEquals(
              url.searchParams.get("configuration"),
              "analysis_assim",
            );
            return Promise.resolve(Response.json([]));
          }
          const reachId = url.pathname.split("/").at(-2)!;
          noaaCalls.push(reachId);
          return Promise.resolve(
            noaaAnalysisResponse(
              reachId,
              now,
              (hoursAgo) =>
                reachId === "12228511" ? hoursAgo < 5 ? 250 : 100 : 300,
            ),
          );
        },
      },
    );

    const body = await json(response);
    assertEquals(response.status, 200);
    assertEquals(noaaCalls.sort(), ["12228511", "12228557"]);
    assertEquals(
      body.modeledConditions.reaches.map((reach: Record<string, unknown>) => [
        reach.name,
        reach.estimatedCfs,
        reach.trend,
        reach.pushState,
      ]),
      [
        ["Betsie Lake–US-31", 250, "Rising", expected],
        ["US-31–Homestead", 300, "Steady", "no_fresh_rise"],
      ],
    );
    assertEquals(body.gauge, undefined);
    assertEquals(
      body.modeledConditions.push.label,
      expected === "fresh_flow_rise" ? "Fresh flow rise" : "Possible",
    );
    assertEquals(
      body.modeledConditions.pushHistory.recentWindowReads.length,
      24,
    );
    assertEquals(
      body.modeledConditions.pushHistory.currentWindow.refreshSlot,
      "12:00",
    );
    assertEquals(body.push.score, null);
    assertEquals(body.fishability.score, null);
    assertEquals(body.riverConditions.metrics, []);
  }
});

Deno.test("Betsie NOAA pilot is hidden on public, unauthorized, and older client requests", async () => {
  const query =
    "?riverId=betsie&runId=betsie_fall_chinook&presentationState=MI";
  const checks = [
    {
      path: "/snapshot",
      email: "brandonkentros@icloud.com",
      capability: BETSIE_PILOT_CAPABILITY,
      status: 200,
    },
    {
      path: "/review/snapshot",
      email: "angler@example.com",
      capability: BETSIE_PILOT_CAPABILITY,
      status: 403,
    },
    {
      path: "/review/snapshot",
      email: "brandonkentros@icloud.com",
      capability: undefined,
      status: 200,
    },
  ];
  for (const check of checks) {
    let requestedProvider = false;
    const response = await handleRiverRunRequest(
      request(check.path + query, { clientCapabilities: check.capability }),
      {
        createAdminClient: () => new MockClient({ email: check.email }),
        now: new Date("2026-09-17T18:00:00Z"),
        weatherSnapshot: {},
        gaugeObservations: [],
        fetchFn: () => {
          requestedProvider = true;
          return Promise.resolve(new Response(null, { status: 503 }));
        },
      },
    );
    assertEquals(response.status, check.status);
    assertEquals((await json(response)).modeledConditions, undefined);
    assertEquals(requestedProvider, false);
  }
});

Deno.test("NOAA reports cover every ungauged corridor and all 31 fall and winter profiles", async () => {
  const ungauged = RIVER_RUN_RIVER_PROFILES.filter((river) =>
    river.foundation?.reaches.length &&
    river.foundation.reaches.every((reach) => !reach.gaugeRepresented)
  );
  assertEquals(
    ungauged.map((river) => river.riverId).sort(),
    Object.keys(RIVER_RUN_NOAA_MODELED_REACHES).sort(),
  );
  const watchFields = [
    "activity",
    "runStage",
    "fishability",
    "fishInRiver",
    "push",
  ];
  let checked = 0;
  for (const river of ungauged) {
    const config = RIVER_RUN_NOAA_MODELED_REACHES[
      river.riverId as keyof typeof RIVER_RUN_NOAA_MODELED_REACHES
    ];
    for (
      const run of RIVER_RUN_RUN_PROFILES.filter((run) =>
        run.riverId === river.riverId &&
        (run.season === "fall" || run.season === "winter")
      )
    ) {
      const referenceDate = run.season === "fall" ? "2026-10-09" : "2027-01-15";
      const date = addDays(
        resolveActiveRunWindow(run, referenceDate).startDate,
        7,
      );
      const now = new Date(date + "T18:00:00Z");
      const expectedIds = config.reaches.map((reach) => reach.modelReachId);
      const read = async (capability: string, ownerReview = false) => {
        const providerIds: number[] = [];
        const response = await handleRiverRunRequest(
          request(
            `${
              ownerReview ? "/review" : ""
            }/snapshot?riverId=${river.riverId}&runId=${run.runId}&presentationState=${river.state}`,
            { clientCapabilities: `river-turbidity-v1,${capability}` },
          ),
          {
            createAdminClient: () =>
              new MockClient({
                email: ownerReview
                  ? "brandonkentros@icloud.com"
                  : "angler@example.com",
              }),
            now,
            weatherSnapshot: {},
            gaugeObservations: [],
            turbidityObservationsBySource: {},
            fetchFn: (input) => {
              const url = new URL(String(input));
              if (url.hostname !== "api.water.noaa.gov") {
                return Promise.resolve(new Response(null, { status: 503 }));
              }
              if (url.pathname.startsWith("/nwm/")) {
                assertMatch(
                  url.pathname,
                  new RegExp(`/${expectedIds.join(",")}/$`),
                );
                return Promise.resolve(Response.json([]));
              }
              const id = url.pathname.split("/").at(-2)!;
              providerIds.push(Number(id));
              return Promise.resolve(noaaAnalysisResponse(
                id,
                now,
                (hoursAgo) =>
                  Number(id) === expectedIds[0] && hoursAgo < 8 ? 120_000 : 100,
              ));
            },
          },
        );
        assertEquals(response.status, 200, run.runId);
        return { body: await json(response), providerIds };
      };
      const [modeled, legacy, owner] = await Promise.all([
        read("river-run-noaa-v1"),
        read(BETSIE_PILOT_CAPABILITY),
        read("river-run-noaa-v1", true),
      ]);
      assertEquals(
        modeled.providerIds.sort(),
        expectedIds.toSorted(),
        run.runId,
      );
      assertEquals(legacy.providerIds, [], run.runId);
      assertEquals(legacy.body.modeledConditions, undefined, run.runId);
      assertEquals(modeled.body.accessTier, "angler", run.runId);
      const flow = modeled.body.modeledConditions;
      assertEquals(flow, owner.body.modeledConditions, run.runId);
      assertEquals(
        flow.reaches.map((reach: { modelReachId: number }) =>
          reach.modelReachId
        ),
        expectedIds,
      );
      assertEquals(flow.reaches[0].estimatedCfs, 120_000);
      assertEquals(
        flow.reaches[0].pushState,
        run.runType === "holding" ? "fresh_flow_rise" : "possible_push",
        run.runId,
      );
      assertEquals(flow.reaches[1].pushState, "no_fresh_rise", run.runId);
      assertEquals(flow.push.score, 64, run.runId);
      assertEquals(flow.pushHistory.recentWindowReads.length, 24, run.runId);
      assertEquals(
        flow.pushHistory.currentWindow.refreshSlot,
        "12:00",
        run.runId,
      );
      assertEquals(
        modeled.body.riverConditions,
        legacy.body.riverConditions,
        run.runId,
      );
      for (const field of watchFields) {
        assertEquals(
          modeled.body[field],
          legacy.body[field],
          `${run.runId}: ${field}`,
        );
      }
      checked++;
    }
  }
  assertEquals(checked, 31);
});

Deno.test("NOAA rollout keeps authentication, release, and trial gates ahead of provider reads", async () => {
  const check = async (
    path: string,
    riverId: string,
    client: MockClient,
    status: number,
    token?: string | null,
    releasedRunIds: RiverRunHandlerDeps["releasedRunIds"] = "all",
  ) => {
    let noaaRequests = 0;
    const response = await handleRiverRunRequest(
      request(
        `${path}?riverId=${riverId}&runId=${riverId}_fall_chinook&presentationState=MI`,
        { clientCapabilities: "river-run-noaa-v1", token },
      ),
      {
        createAdminClient: () => client,
        releasedRunIds,
        now: new Date("2026-09-21T18:00:00Z"),
        weatherSnapshot: {},
        gaugeObservations: [],
        fetchFn: (input) => {
          if (new URL(String(input)).hostname === "api.water.noaa.gov") {
            noaaRequests++;
          }
          return Promise.resolve(new Response(null, { status: 503 }));
        },
      },
    );
    assertEquals(response.status, status);
    assertEquals((await json(response)).modeledConditions, undefined);
    assertEquals(noaaRequests, 0);
  };
  const angler = new MockClient({ email: "angler@example.com" });
  await check("/snapshot", "platte", angler, 401, null);
  await check("/review/snapshot", "platte", angler, 403);
  await check("/snapshot", "platte", angler, 404, undefined, [
    "pere_marquette_fall_chinook",
  ]);
  await check(
    "/snapshot",
    "platte",
    new MockClient({
      subscriptionTier: "free",
      freeRiverRunTrial: {
        usedAt: "2026-09-20T19:00:00Z",
        riverId: "betsie",
        runId: "betsie_fall_chinook",
      },
    }),
    403,
  );
  await check(
    "/snapshot",
    "pere_marquette",
    angler,
    200,
  );
});

Deno.test("Root Steelhead Push Watch spans December and hands off to winter on January 1", async () => {
  for (
    const [season, date, expectedEnd, expected] of [
      ["fall", "2026-12-08", "2026-12-31", "Possible"],
      ["fall", "2026-12-31", "2026-12-31", "Possible"],
      ["fall", "2027-01-01", "2026-12-31", "Complete"],
      ["winter", "2027-01-01", "2027-02-28", "Fresh flow rise"],
    ]
  ) {
    const now = new Date(date + "T18:00:00Z");
    const response = await handleRiverRunRequestBase(
      request(
        `/review/snapshot?riverId=root&runId=root_${season}_steelhead&presentationState=WI`,
        { clientCapabilities: "river-run-noaa-v1" },
      ),
      {
        createAdminClient: () =>
          new MockClient({ email: "brandonkentros@icloud.com" }),
        now,
        weatherSnapshot: {},
        gaugeObservations: [],
        fetchFn: (input) => {
          const url = new URL(String(input));
          if (url.pathname.startsWith("/nwps/")) {
            const reachId = url.pathname.split("/").at(-2)!;
            return Promise.resolve(
              noaaAnalysisResponse(
                reachId,
                now,
                (hoursAgo) => hoursAgo < 8 ? 2_000 : 100,
              ),
            );
          }
          return Promise.resolve(new Response(null, { status: 503 }));
        },
      },
    );
    assertEquals(response.status, 200);
    const body = await json(response);
    assertEquals(
      body.configVersion,
      "2026-12-08-root-wisconsin-winter-pass4-v1",
    );
    assertEquals(body.modeledConditions.push.label, expected);
    assertEquals(
      body.modeledConditions.pushHistory.trackingEndDate,
      expectedEnd,
    );
    if (season === "fall") {
      assertEquals(body.pushHistory.trackingEndDate, expectedEnd);
      assertEquals(
        body.push.reasonCodes.includes("push_tracking_complete"),
        expected === "Complete",
      );
    }
  }
});

Deno.test("Every released fall report with a winter handoff keeps Push active through its last day", async () => {
  const winterRuns = RIVER_RUN_RUN_PROFILES.filter((run) =>
    run.season === "winter" && run.runType === "holding"
  );
  const handoffs = new Set<string>();
  for (const winter of winterRuns) {
    const fall = RIVER_RUN_RUN_PROFILES.find((run) =>
      run.riverId === winter.riverId && run.species === winter.species &&
      run.season === "fall"
    );
    assert(fall, winter.runId);
    handoffs.add(fall.runId);
    const river = RIVER_RUN_RIVER_PROFILES.find((r) =>
      r.riverId === fall.riverId
    );
    assert(river, fall.runId);
    const fallEnd = resolveActiveRunWindow(fall, "2026-11-01").endDate;
    const winterStart = resolveActiveRunWindow(winter, "2027-01-17").startDate;
    assertEquals(addDays(fallEnd, 1), winterStart, fall.runId);
    const usesNoaa = Object.hasOwn(
      RIVER_RUN_NOAA_MODELED_REACHES,
      fall.riverId,
    );
    const usesMeasure = fall.push?.model === "direct_event_state";
    assert(usesMeasure || usesNoaa, fall.runId);

    for (
      const [run, date, expectedStatus] of [
        [fall, fallEnd, 200],
        [fall, winterStart, 409],
        [winter, winterStart, 200],
      ] as const
    ) {
      const now = new Date(date + "T18:00:00Z");
      const response = await handleRiverRunRequest(
        request(
          `/snapshot?riverId=${river.riverId}&runId=${run.runId}&presentationState=${river.state}`,
          { clientCapabilities: "river-run-noaa-v1" },
        ),
        {
          createAdminClient: () => new MockClient(),
          now,
          weatherSnapshot: {},
          gaugeObservations: [],
          fetchFn: (input) => {
            const url = new URL(String(input));
            if (
              url.hostname === "api.water.noaa.gov" &&
              url.pathname.startsWith("/nwps/")
            ) {
              const reachId = url.pathname.split("/").at(-2)!;
              return Promise.resolve(
                noaaAnalysisResponse(reachId, now, () => 100),
              );
            }
            return Promise.resolve(new Response(null, { status: 503 }));
          },
        },
      );
      assertEquals(response.status, expectedStatus, `${run.runId} on ${date}`);
      if (response.status !== 200) continue;
      const body = await json(response);
      if (usesNoaa) {
        assertEquals(body.modeledConditions.push.label, "Neutral", run.runId);
        assertEquals(
          body.modeledConditions.pushHistory.trackingEndDate,
          run === fall ? fallEnd : resolveActiveRunWindow(winter, date).endDate,
          run.runId,
        );
      }
      if (run === fall && usesMeasure) {
        assertEquals(body.pushHistory.trackingEndDate, fallEnd, fall.runId);
        assert(
          !body.push.reasonCodes.includes("push_tracking_complete"),
          fall.runId,
        );
      }
    }
  }
  assertEquals(handoffs.size, winterRuns.length);
  assertEquals(handoffs.size, 24);
});

Deno.test("A stale completed Push refresh rebuilds during the handoff without invalidating a free replay", async () => {
  const client = new MockClient({ subscriptionTier: "free" });
  const path =
    "/snapshot?riverId=milwaukee&runId=milwaukee_fall_steelhead&presentationState=WI";
  const deps = {
    createAdminClient: () => client,
    now: new Date("2026-12-08T18:00:00Z"),
    weatherSnapshot: {},
    gaugeObservations: [],
    fetchFn: () => Promise.resolve(new Response(null, { status: 503 })),
  };
  const first = await handleRiverRunRequest(request(path), deps);
  assertEquals(first.status, 200);
  const firstBody = await json(first);
  assertEquals(firstBody.accessTier, "free_trial");
  const [cached] = client.rows.river_run_condition_refreshes;
  cached.push = {
    ...firstBody.push,
    score: null,
    label: "Monitoring complete",
    reasonCodes: ["push_tracking_complete"],
  };
  const replay = await handleRiverRunRequest(request(path), deps);
  assertEquals(replay.status, 200);
  const body = await json(replay);
  assertEquals(body.accessTier, "free_trial");
  assertEquals(body.configVersion, firstBody.configVersion);
  assertEquals(body.push, firstBody.push);
});

Deno.test("owner-review catalog retains publicly released Midwest rivers for older clients", async () => {
  const response = await handleRiverRunRequestBase(
    request("/review/rivers"),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );
  const body = await json(response);
  const wisconsin = body.states.find(
    (state: { state: string }) => state.state === "WI",
  );
  const indiana = body.states.find(
    (state: { state: string }) => state.state === "IN",
  );

  assertEquals(response.status, 200);
  assertEquals(
    wisconsin.rivers.map((river: { riverId: string }) => river.riverId).sort(),
    [
      "bois_brule",
      "kewaunee_river",
      "manitowoc",
      "milwaukee",
      "root",
      "sheboygan",
    ],
  );
  assertEquals(
    indiana.rivers.map((river: { riverId: string }) => river.riverId).sort(),
    ["st_joseph", "trail_creek"],
  );
});

Deno.test("owner-review snapshot serves released Midwest rivers without a capability gate", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=trail_creek&runId=trail_creek_fall_chinook&presentationState=IN",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );

  assertEquals(response.status, 200);
});

Deno.test("owner-review catalog retains released fall 2026 rivers without the old capability", async () => {
  const response = await handleRiverRunRequestBase(
    request("/review/rivers", {
      clientCapabilities: "midwest-owner-review-v1",
    }),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );
  const body = await json(response);
  const riverIds = body.states.flatMap(
    (state: { rivers: Array<{ riverId: string }> }) =>
      state.rivers.map((river) => river.riverId),
  );

  assertEquals(response.status, 200);
  assert(riverIds.includes("clackamas"));
  assert(riverIds.includes("manitowoc"));
  assert(riverIds.includes("oswego"));
});

Deno.test("old fall 2026 capability no longer hides other released rivers", async () => {
  const response = await handleRiverRunRequestBase(
    request("/review/rivers", {
      clientCapabilities: "fall-2026-owner-review-v1",
    }),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );
  const body = await json(response);
  const riverIds = body.states.flatMap(
    (state: { rivers: Array<{ riverId: string }> }) =>
      state.rivers.map((river) => river.riverId),
  );

  assertEquals(response.status, 200);
  for (const riverId of ["clackamas", "manitowoc", "oswego"]) {
    assert(riverIds.includes(riverId));
  }
  assert(riverIds.includes("trail_creek"));
  assert(riverIds.includes("kewaunee_river"));
});

Deno.test("released Umpqua rivers are public and remain available in owner review", async () => {
  const admin = {
    createAdminClient: () =>
      new MockClient({ email: "brandonkentros@icloud.com" }),
  };
  const withoutCapability = await handleRiverRunRequestBase(
    request("/review/rivers"),
    admin,
  );
  const withoutIds = (await json(withoutCapability)).states.flatMap(
    (state: { rivers: Array<{ riverId: string }> }) =>
      state.rivers.map((river) => river.riverId),
  );
  assertEquals(withoutCapability.status, 200);
  assertEquals(withoutIds.includes("umpqua_mainstem"), true);
  assertEquals(withoutIds.includes("north_umpqua"), true);

  const compatible = await handleRiverRunRequestBase(
    request("/review/rivers", {
      clientCapabilities: "river_run_umpqua_fall_v1",
    }),
    admin,
  );
  const body = await json(compatible);
  const oregon = body.states.find(
    (state: { state: string }) => state.state === "OR",
  );
  assertEquals(compatible.status, 200);
  assert(
    oregon.rivers.some(
      (river: { riverId: string }) => river.riverId === "umpqua_mainstem",
    ),
  );
  assert(
    oregon.rivers.some(
      (river: { riverId: string }) => river.riverId === "north_umpqua",
    ),
  );

  const publicCatalog = await handleRiverRunRequestBase(request("/rivers"), {
    publicEnabled: true,
  });
  const publicIds = (await json(publicCatalog)).states.flatMap(
    (state: { rivers: Array<{ riverId: string }> }) =>
      state.rivers.map((river) => river.riverId),
  );
  assertEquals(publicIds.includes("umpqua_mainstem"), true);
  assertEquals(publicIds.includes("north_umpqua"), true);
});

Deno.test("compatible owner-review clients can render every Umpqua fall snapshot", async () => {
  const client = new MockClient({ email: "brandonkentros@icloud.com" });
  const requests = [
    {
      riverId: "umpqua_mainstem",
      runId: "umpqua_mainstem_fall_chinook",
    },
    {
      riverId: "umpqua_mainstem",
      runId: "umpqua_mainstem_fall_coho",
    },
    {
      riverId: "north_umpqua",
      runId: "north_umpqua_fall_coho",
    },
  ];

  for (const item of requests) {
    const response = await handleRiverRunRequestBase(
      request(
        `/review/snapshot?riverId=${item.riverId}&runId=${item.runId}&presentationState=OR`,
        { clientCapabilities: "river_run_umpqua_fall_v1" },
      ),
      {
        createAdminClient: () => client,
        now: new Date("2026-09-29T18:00:00.000Z"),
        gaugeObservations: [],
        waterTemperatureObservationsBySource: {},
        weatherSnapshot: {},
        seasonalContextsByMetric: {
          flow_cfs: null,
          gage_height_ft: null,
          water_temp_f: null,
        },
        fetchFn: () =>
          Promise.resolve(new Response("Not found", { status: 404 })),
      },
    );
    const body = await json(response);

    assertEquals(response.status, 200, item.runId);
    assertEquals(body.riverId, item.riverId, item.runId);
    assertEquals(body.runId, item.runId, item.runId);
    assert(body.runStage, item.runId);
    assert(body.activity, item.runId);
    assert(body.push, item.runId);
    assert(body.fishability, item.runId);
    assert(body.fishInRiver, item.runId);
  }
});

Deno.test("released Umpqua owner-review snapshots no longer require a client capability", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=umpqua_mainstem&runId=umpqua_mainstem_fall_coho&presentationState=OR",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-09-29T18:00:00.000Z"),
      gaugeObservations: [],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: {},
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      fetchFn: () =>
        Promise.resolve(new Response("Not found", { status: 404 })),
    },
  );

  const body = await json(response);
  assertEquals(response.status, 200);
  assertEquals(body.riverId, "umpqua_mainstem");
  assertEquals(body.runId, "umpqua_mainstem_fall_coho");
});

Deno.test("Oswego owner-review snapshot runs direct flow Push without Timing or temperature", async () => {
  const client = new MockClient({ email: "brandonkentros@icloud.com" });
  const gaugeObservations: NormalizedGaugeObservation[] = Array.from(
    { length: 29 },
    (_, index) => {
      const observedAt = new Date(
        Date.parse("2026-09-19T08:00:00.000Z") + index * 60 * 60 * 1000,
      ).toISOString();
      const rising = observedAt >= "2026-09-20T08:00:00.000Z";
      return {
        provider: "USGS",
        siteId: "04249000",
        observedAt,
        flow_cfs: rising ? 6_000 : 3_000,
        gage_height_ft: rising ? 5.1 : 4.2,
        source: "usgs_continuous_values",
      } as const;
    },
  );
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=oswego&runId=oswego_fall_chinook&presentationState=NY",
      { clientCapabilities: "fall-2026-owner-review-v1" },
    ),
    {
      createAdminClient: () => client,
      now: new Date("2026-09-20T12:10:00.000Z"),
      gaugeObservations,
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: envData,
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.conditionsSuggest.label, "Unavailable");
  assertEquals(body.push.label, "Strong");
  assertEquals(
    body.push.rulesVersion,
    "oswego-fall-chinook-direct-push-pilot-v3",
  );
  assertEquals(body.waterTemperature.sourceType, "unavailable");
  assertEquals(body.pushHistory.recentWindowReads.length, 24);
  assertEquals(
    body.pushHistory.recentWindowReads.filter(
      (read: { status?: string }) => read.status === "missing",
    ).length,
    23,
  );
});

Deno.test("owner-review snapshot serves released fall 2026 rivers without the old capability", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=oswego&runId=oswego_fall_chinook&presentationState=NY",
      { clientCapabilities: "midwest-owner-review-v1" },
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );

  assertEquals(response.status, 200);
});

Deno.test("owner-review catalog is admin-only and includes every released river", async () => {
  const forbidden = await handleRiverRunRequestBase(
    request("/review/rivers", {
      clientCapabilities: "midwest-owner-review-v1",
    }),
    { createAdminClient: () => new MockClient() },
  );
  assertEquals(forbidden.status, 403);
  assertEquals((await json(forbidden)).error, "river_run_review_forbidden");

  const response = await handleRiverRunRequestBase(
    request("/review/rivers", {
      clientCapabilities: "midwest-owner-review-v1",
    }),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
    },
  );
  const body = await json(response);
  const wisconsin = body.states.find(
    (state: { state: string }) => state.state === "WI",
  );
  const washington = body.states.find(
    (state: { state: string }) => state.state === "WA",
  );
  const newYork = body.states.find(
    (state: { state: string }) => state.state === "NY",
  );
  const indiana = body.states.find(
    (state: { state: string }) => state.state === "IN",
  );

  assertEquals(response.status, 200);
  assertEquals(
    wisconsin.rivers.map((river: { riverId: string }) => river.riverId).sort(),
    [
      "bois_brule",
      "kewaunee_river",
      "manitowoc",
      "milwaukee",
      "root",
      "sheboygan",
    ],
  );
  assertEquals(
    wisconsin.rivers.every(
      (river: { runs: Array<{ species: string }> }) =>
        river.runs.length >= 3 &&
        river.runs.some((run) => run.species === "chinook_salmon"),
    ),
    true,
  );
  assertEquals(
    indiana.rivers.map((river: { riverId: string }) => river.riverId).sort(),
    ["st_joseph", "trail_creek"],
  );
  assertEquals(
    indiana.rivers.find((river: { riverId: string }) =>
      river.riverId === "trail_creek"
    ).runs.map((run: { species: string }) => run.species).sort(),
    ["chinook_salmon", "coho_salmon", "steelhead"],
  );
  assertEquals(
    washington.rivers.map((river: { riverId: string }) => river.riverId)
      .sort(),
    ["cowlitz", "green", "puyallup"],
  );
  assertEquals(
    washington.rivers.every(
      (river: { riverId: string; runs: Array<{ species: string }> }) =>
        river.runs.length === (river.riverId === "cowlitz" ? 3 : 2) &&
        river.runs.some((run) => run.species === "steelhead") ===
          (river.riverId === "cowlitz") &&
        river.runs.some((run) => run.species === "chinook_salmon") &&
        river.runs.some((run) => run.species === "coho_salmon"),
    ),
    true,
  );
  assertEquals(
    newYork.rivers.map((river: { riverId: string }) => river.riverId).sort(),
    ["lower_genesee", "oak_orchard", "oswego", "salmon_ny"],
  );
  assertEquals(
    newYork.rivers.map(
      (river: { riverId: string; runs: unknown[] }) => [
        river.riverId,
        river.runs.length,
      ],
    ).sort(),
    [["lower_genesee", 4], ["oak_orchard", 5], ["oswego", 5], ["salmon_ny", 5]],
  );
});

Deno.test("Salmon River owner-review snapshot keeps Pineville Gauge Read separate from Limited Activity", async () => {
  const now = new Date("2026-10-01T16:00:00.000Z");
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=salmon_ny&runId=salmon_ny_fall_chinook&presentationState=NY",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now,
      gaugeObservations: [{
        provider: "USGS",
        siteId: "04250200",
        observedAt: "2026-10-01T15:45:00.000Z",
        flow_cfs: 335,
        gage_height_ft: 5.42,
        source: "usgs_continuous_values",
      }],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: {
        fetched_at: now.toISOString(),
        weather_available: true,
        hourly_activity_weather: Array.from({ length: 24 }, (_, hour) => ({
          time_local: `2026-10-01T${String(hour).padStart(2, "0")}:00`,
          cloud_cover_pct: 55,
          shortwave_w_m2: hour >= 7 && hour < 19 ? 280 : 0,
          clear_sky_shortwave_w_m2: hour >= 7 && hour < 19 ? 600 : 0,
          precipitation_in: 0,
        })),
      },
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.riverConditions.status, "available");
  assertEquals(
    body.riverConditions.metrics.find((metric: { metric: string }) =>
      metric.metric === "flow_cfs"
    ).value,
    335,
  );
  assertEquals(
    body.riverConditions.metrics.every((metric: { siteId: string }) =>
      metric.siteId === "04250200"
    ),
    true,
  );
  assertEquals(body.waterTemperature, undefined);
  assertEquals(body.activity.confidence, "Limited");
  assertEquals(body.fishability.label, "Unavailable");
  assertEquals(body.push.label, "Neutral");
  assertMatch(body.push.detail, /No elevated direct water signal/i);
  assertEquals(body.dataQuality.label, "Limited");
  assertMatch(body.activity.detail, /weather-only/i);
});

Deno.test("New York contextual gauges display live but cannot create Fishing Shape or Full Activity", async () => {
  const now = new Date("2026-10-15T16:00:00.000Z");
  const cases = [
    {
      riverId: "oak_orchard",
      runId: "oak_orchard_fall_chinook",
      siteId: "04220045",
      sourceId: "oak_orchard_shelby_temperature",
      flowCfs: 64.2,
      gageHeightFt: 6.55,
      waterTempF: 66.2,
      reachPattern: /Context only.*Shelby.*Waterport Reservoir.*Waterport Dam/i,
    },
    {
      riverId: "lower_genesee",
      runId: "lower_genesee_fall_chinook",
      siteId: "04231600",
      sourceId: "lower_genesee_ford_street_temperature",
      flowCfs: 694,
      gageHeightFt: 12.83,
      waterTempF: 70.7,
      reachPattern: /Context only.*Ford Street.*Lower Falls/i,
    },
  ] as const;

  for (const item of cases) {
    const response = await handleRiverRunRequestBase(
      request(
        `/review/snapshot?riverId=${item.riverId}&runId=${item.runId}&presentationState=NY`,
      ),
      {
        createAdminClient: () =>
          new MockClient({ email: "brandonkentros@icloud.com" }),
        now,
        gaugeObservations: [{
          provider: "USGS",
          siteId: item.siteId,
          observedAt: "2026-10-15T15:45:00.000Z",
          flow_cfs: item.flowCfs,
          gage_height_ft: item.gageHeightFt,
          source: "usgs_continuous_values",
        }],
        waterTemperatureObservationsBySource: {
          [item.sourceId]: [{
            provider: "USGS",
            sourceId: item.sourceId,
            siteId: item.siteId,
            observedAt: "2026-10-15T15:45:00.000Z",
            waterTempF: item.waterTempF,
            approvalStatus: "provisional",
            source: "usgs_continuous_values",
          }],
        },
        weatherSnapshot: {
          fetched_at: now.toISOString(),
          weather_available: true,
          hourly_activity_weather: Array.from({ length: 24 }, (_, hour) => ({
            time_local: `2026-10-15T${String(hour).padStart(2, "0")}:00`,
            cloud_cover_pct: 55,
            shortwave_w_m2: hour >= 7 && hour < 19 ? 280 : 0,
            clear_sky_shortwave_w_m2: hour >= 7 && hour < 19 ? 600 : 0,
            precipitation_in: 0,
          })),
        },
        seasonalContextsByMetric: {
          flow_cfs: null,
          gage_height_ft: null,
          water_temp_f: null,
        },
      },
    );
    const body = await json(response);
    const flow = body.riverConditions.metrics.find(
      (metric: { metric: string }) => metric.metric === "flow_cfs",
    );
    const temperature = body.riverConditions.metrics.find(
      (metric: { metric: string }) => metric.metric === "water_temp_f",
    );

    assertEquals(response.status, 200, item.riverId);
    assertEquals(body.riverConditions.status, "available", item.riverId);
    assertEquals(flow.value, item.flowCfs, item.riverId);
    assertEquals(temperature.value, item.waterTempF, item.riverId);
    assertEquals(flow.siteId, item.siteId, item.riverId);
    assertEquals(temperature.siteId, item.siteId, item.riverId);
    assertMatch(flow.representedReach, item.reachPattern, item.riverId);
    assertEquals(body.activity.confidence, "Limited", item.riverId);
    assertMatch(body.activity.detail, /weather-only/i, item.riverId);
    assertEquals(body.fishability.label, "Unavailable", item.riverId);
  }
});

Deno.test("Cowlitz owner-review snapshot includes a facility-scoped count without using dispositions", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=cowlitz&runId=cowlitz_fall_chinook&presentationState=WA",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-08-30T18:00:00.000Z"),
      gaugeObservations: [{
        provider: "USGS",
        siteId: "14243000",
        observedAt: "2026-08-30T17:45:00.000Z",
        flow_cfs: 2_550,
        gage_height_ft: 33.12,
        source: "usgs_continuous_values",
      }],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: {},
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      fetchFn: () =>
        Promise.resolve(
          new Response(`
        <p><strong>Cowlitz Fish Report</strong></p><p>August 24, 2026</p>
        <p>Last week, Tacoma Power employees recovered 17 Fall Chinook adults,
        three Fall Chinook jacks over five days of operations at the Cowlitz Salmon Hatchery separator.</p>
        <p>Tacoma Power employees released 15 Fall Chinook adults into the Tilton River
        and recycled 1,821 Summer-run Steelhead.</p>
      `),
        ),
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.fishCounts.status, "available");
  assertEquals(body.fishCounts.observationType, "separator_recovery");
  assertEquals(body.fishCounts.observedTotal, 20);
  assertEquals(body.fishCounts.adultTotal, 17);
  assertEquals(body.fishCounts.jackTotal, 3);
  assertEquals(body.fishCounts.reportDate, "2026-08-24");
  assertMatch(body.fishCounts.limitation, /not total lower-river abundance/i);
});

Deno.test("owner-review snapshot uses current provider inputs without fixture substitution", async () => {
  const client = new MockClient({ email: "brandonkentros@icloud.com" });
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI&localDate=1999-01-01",
    ),
    {
      createAdminClient: () => client,
      now: new Date("2026-08-24T23:00:00.000Z"),
      gaugeObservations: [{
        provider: "USGS",
        siteId: "04119000",
        observedAt: "2026-08-24T22:45:00.000Z",
        flow_cfs: 2_500,
        gage_height_ft: 5.42,
        source: "usgs_continuous_values",
      }],
      waterTemperatureObservationsBySource: {
        grand_north_park_temperature: [{
          provider: "USGS",
          sourceId: "grand_north_park_temperature",
          siteId: "04118564",
          observedAt: "2026-08-24T22:45:00.000Z",
          waterTempF: 74.7,
          approvalStatus: "provisional",
          source: "usgs_continuous_values",
        }],
      },
      weatherSnapshot: {},
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "owner-review-test-engine",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.localDate, "2026-08-24");
  assertEquals(body.runId, "grand_fall_chinook");
  assertEquals(body.engineVersion, "owner-review-test-engine");
  assertEquals(body.riverConditions.status, "available");
  assertEquals(
    body.riverConditions.metrics.find((metric: { metric: string }) =>
      metric.metric === "flow_cfs"
    ).value,
    2_500,
  );
  assertEquals(
    body.riverConditions.metrics.find((metric: { metric: string }) =>
      metric.metric === "water_temp_f"
    ).value,
    74.7,
  );
  assertEquals(
    body.riverConditions.dataVersion,
    "river-live-conditions-v7",
  );
  assertEquals(
    body.riverConditions.metrics.some(
      (metric: { metric: string }) => metric.metric === "turbidity_fnu",
    ),
    false,
  );
  assertEquals(body.activity.label, "Unavailable");
});

Deno.test("turbidity is returned only to capable clients and remains a raw reach read", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI",
      { clientCapabilities: "river-turbidity-v1" },
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-08-24T23:00:00.000Z"),
      gaugeObservations: [{
        provider: "USGS",
        siteId: "04119000",
        observedAt: "2026-08-24T22:45:00.000Z",
        flow_cfs: 2_500,
        gage_height_ft: 5.42,
        source: "usgs_continuous_values",
      }],
      waterTemperatureObservationsBySource: {
        grand_north_park_temperature: [{
          provider: "USGS",
          sourceId: "grand_north_park_temperature",
          siteId: "04118564",
          observedAt: "2026-08-24T22:45:00.000Z",
          waterTempF: 74.7,
          source: "usgs_continuous_values",
        }],
      },
      turbidityObservationsBySource: {
        grand_north_park_turbidity: [{
          provider: "USGS",
          sourceId: "grand_north_park_turbidity",
          siteId: "04118564",
          observedAt: "2026-08-24T22:45:00.000Z",
          turbidityFnu: 3.4,
          approvalStatus: "Provisional",
          source: "usgs_continuous_values",
        }],
      },
      weatherSnapshot: {},
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
        turbidity_fnu: null,
      },
    },
  );
  const body = await json(response);
  const turbidity = body.riverConditions.metrics.find(
    (metric: { metric: string }) => metric.metric === "turbidity_fnu",
  );

  assertEquals(response.status, 200);
  assertEquals(body.riverConditions.status, "available");
  assertEquals(turbidity.value, 3.4);
  assertEquals(turbidity.unit, "FNU");
  assertEquals(turbidity.label, "Downtown Turbidity");
  assertMatch(turbidity.representedReach, /North Park Street/i);
  assertEquals(turbidity.seasonalContext, undefined);
});

Deno.test("owner-review snapshot fails closed when current providers have no usable readings", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-08-24T23:00:00.000Z"),
      gaugeObservations: [],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: {},
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.riverConditions.status, "unavailable");
  assertEquals(
    body.riverConditions.metrics.every(
      (metric: { value: number | null }) => metric.value === null,
    ),
    true,
  );
  assertEquals(body.fishability.label, "Unavailable");
  assertEquals(body.activity.label, "Unavailable");
});

Deno.test("Grand owner-review Activity becomes Full only with fresh Fulton, North Park, and weather inputs", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-09-20T20:30:00.000Z"),
      gaugeObservations: [
        {
          provider: "USGS",
          siteId: "04119000",
          observedAt: "2026-09-19T19:30:00.000Z",
          flow_cfs: 2_200,
          source: "usgs_continuous_values",
        },
        {
          provider: "USGS",
          siteId: "04119000",
          observedAt: "2026-09-20T19:30:00.000Z",
          flow_cfs: 2_350,
          gage_height_ft: 4.9,
          source: "usgs_continuous_values",
        },
      ],
      waterTemperatureObservationsBySource: {
        grand_north_park_temperature: [{
          provider: "USGS",
          sourceId: "grand_north_park_temperature",
          siteId: "04118564",
          observedAt: "2026-09-20T19:30:00.000Z",
          waterTempF: 58,
          approvalStatus: "provisional",
          source: "usgs_continuous_values",
        }],
      },
      weatherSnapshot: grandActivityWeatherData,
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "grand-observed-test-engine",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.activity.confidence, "Full");
  assertEquals(body.activity.blocks.length, 4);
  assert(body.activity.score !== null);
  assertEquals(body.freshness.gauge, "fresh");
  assertEquals(body.freshness.waterTemperature, "fresh");
  assertEquals(body.waterTemperature.waterTempF, 58);
  assertEquals(body.seasonalZone.basis, "seasonal_calendar");
  assertEquals(body.seasonalZone.orientationOnly, true);
  assertEquals(body.seasonalZone.foundationReachIds, [
    "grand_lower",
    "grand_middle_passage",
  ]);
  assertMatch(body.activity.detail, /downtown Grand Rapids mainstem/i);
  assertMatch(body.activity.detail, /does not directly measure Grand Haven/i);
});

Deno.test("Grand owner-review Activity is capped Moderate when North Park temperature is missing", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/review/snapshot?riverId=grand&runId=grand_fall_chinook&presentationState=MI",
    ),
    {
      createAdminClient: () =>
        new MockClient({ email: "brandonkentros@icloud.com" }),
      now: new Date("2026-09-20T20:30:00.000Z"),
      gaugeObservations: [{
        provider: "USGS",
        siteId: "04119000",
        observedAt: "2026-09-20T19:30:00.000Z",
        flow_cfs: 2_350,
        source: "usgs_continuous_values",
      }],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: grandActivityWeatherData,
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "grand-partial-test-engine",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.activity.confidence, "Moderate");
  assert(body.activity.score !== null && body.activity.score <= 64);
  assertEquals(body.freshness.waterTemperature, "missing");
});

Deno.test("production snapshot timing ignores caller query overrides", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=1999-01-01&localTime=00:01&refreshAtUtc=1999-01-01T00:01:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      publicEnabled: true,
      now: new Date("2026-09-20T20:30:00.000Z"),
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      seasonalContextsByMetric: {
        flow_cfs: {
          average: 540,
          p10: 400,
          p25: 470,
          median: 540,
          p75: 630,
          p90: 800,
          historicalYears: 87,
          sampleCount: 609,
          availableWindowDays: 7,
          windowRadiusDays: 3,
          windowStartMonthDay: "09-17",
          windowEndMonthDay: "09-23",
          recordKind: "long_term",
          baselineVersion: "test-live-baseline",
          source: "usgs_statistics",
        },
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.localDate, "2026-09-20");
  assertEquals(body.refreshSlot, "16:00");
  assertEquals(body.conditionRefreshAt, "2026-09-20T20:30:00.000Z");
});

Deno.test("live conditions refresh hourly independently of primitive cadence", async () => {
  const response = await handleRiverRunRequestBase(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun, PERE_MARQUETTE_FALL_STEELHEAD_RUN_PROFILE],
      publicEnabled: true,
      now: new Date("2026-12-01T18:30:00.000Z"),
      gaugeObservations: [gaugeObservation],
      waterTemperatureObservationsBySource: {},
      weatherSnapshot: envData,
      seasonalContextsByMetric: {
        flow_cfs: null,
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.refreshSlot, "00:00");
  assertEquals(body.riverConditions.refreshSlot, "13:00");
});

Deno.test("production snapshot ignores caller weather payload", async () => {
  const injectedWeather = encodeURIComponent(JSON.stringify(envData));
  const response = await handleRiverRunRequestBase(
    request(
      `/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&envData=${injectedWeather}`,
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      publicEnabled: true,
      now: new Date("2026-09-20T20:30:00.000Z"),
      gaugeObservations: [gaugeObservation],
      fetchFn: async () => ({ ok: false, json: async () => ({}) }),
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.freshness.weather, "missing");
});

Deno.test("internal refresh requires a secret and warms the current slot", async () => {
  const forbidden = await handleRiverRunRequestBase(
    request("/internal/refresh", { method: "POST" }),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      internalSecret: "correct-internal-secret",
      now: new Date("2026-09-20T20:30:00.000Z"),
    },
  );
  assertEquals(forbidden.status, 403);

  const client = new MockClient();
  const response = await handleRiverRunRequestBase(
    request("/internal/refresh", {
      method: "POST",
      internalKey: "correct-internal-secret",
    }),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      internalSecret: "correct-internal-secret",
      now: new Date("2026-09-20T20:30:00.000Z"),
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.targetCount, 1);
  assertEquals(body.failedCount, 0);
  assertEquals(body.results[0].refreshSlot, "16:00");
  assert(
    client.upserts.some((item) =>
      item.table === "river_run_condition_refreshes"
    ),
  );
});

Deno.test("visible snapshot without user token returns 401", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook",
      { token: null },
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
    },
  );
  assertEquals(response.status, 401);
  assertEquals((await json(response)).error, "unauthorized");
});

Deno.test("visible snapshot with invalid token returns 401", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook",
      { token: "invalid-token" },
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
    },
  );
  assertEquals(response.status, 401);
  assertEquals((await json(response)).error, "unauthorized");
});

Deno.test("visible snapshot with valid token returns 200", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  assertEquals(response.status, 200);
  const body = await json(response);
  assertEquals(body.seasonalZone.basis, "seasonal_calendar");
  assertEquals(body.seasonalZone.orientationOnly, true);
});

Deno.test("free user gets one lifetime snapshot and same-refresh replay only", async () => {
  const client = new MockClient({ subscriptionTier: "free" });
  const path =
    "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z";
  const deps = {
    createAdminClient: () => client,
    runs: [enabledRun],
    gaugeObservations: [gaugeObservation],
    weatherSnapshot: envData,
    engineVersion: "free-trial-engine",
    configVersion: "free-trial-config",
  };

  const first = await handleRiverRunRequest(request(path), deps);
  assertEquals(first.status, 200);
  assertEquals((await json(first)).accessTier, "free_trial");
  const claimed = client.rows.profiles[0];
  assertEquals(claimed.free_river_run_trial_river_id, "pere_marquette");
  assertEquals(
    claimed.free_river_run_trial_run_id,
    "pere_marquette_fall_chinook",
  );
  assertEquals(claimed.free_river_run_trial_local_date, "2026-08-15");
  assertEquals(claimed.free_river_run_trial_refresh_slot, "16:00");

  const replay = await handleRiverRunRequest(request(path), deps);
  assertEquals(replay.status, 200);
  assertEquals((await json(replay)).accessTier, "free_trial");

  const nextRefresh = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=20:30&refreshAtUtc=2026-08-16T00:30:00.000Z",
    ),
    deps,
  );
  assertEquals(nextRefresh.status, 403);
  assertEquals((await json(nextRefresh)).error, "subscription_required");
});

Deno.test("spent free River Migration trial blocks every other combination", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () =>
        new MockClient({
          subscriptionTier: "free",
          freeRiverRunTrial: {
            usedAt: "2026-08-15T19:00:00.000Z",
            riverId: "betsie",
            runId: "betsie_fall_chinook",
            presentationState: "MI",
            localDate: "2026-08-15",
            refreshSlot: "16:00",
            engineVersion: "free-trial-engine",
            configVersion: "free-trial-config",
          },
        }),
      runs: [enabledRun],
      engineVersion: "free-trial-engine",
      configVersion: "free-trial-config",
    },
  );
  assertEquals(response.status, 403);
  assertEquals((await json(response)).error, "subscription_required");
});

Deno.test("visible snapshot accepts Master Angler access", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=betsie&runId=betsie_fall_chinook",
    ),
    {
      createAdminClient: () =>
        new MockClient({ subscriptionTier: "master_angler" }),
      rivers: [BETSIE_RIVER_PROFILE],
      runs: [enabledBetsieRun],
      now: new Date("2026-09-15T20:30:00.000Z"),
      engineVersion: "test-engine",
      configVersion: "test-betsie-config",
    },
  );
  assertEquals(response.status, 200);
});

Deno.test("Betsie snapshot fetches only weather for its seasonal Activity", async () => {
  let providerCalls = 0;
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=betsie&runId=betsie_fall_chinook&localDate=2026-09-15&localTime=16:30&refreshAtUtc=2026-09-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      rivers: [BETSIE_RIVER_PROFILE],
      runs: [enabledBetsieRun],
      fetchFn: async () => {
        providerCalls += 1;
        throw new Error(
          "weather offline",
        );
      },
      now: new Date("2026-09-15T20:30:00.000Z"),
      engineVersion: "test-engine",
      configVersion: "test-betsie-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(providerCalls, 2);
  assertEquals(body.runStage.label, "Peak");
  assertEquals(body.fishInRiver.score, 100);
  assertEquals(body.conditionsSuggest.label, "Unavailable");
  assertEquals(body.conditionsSuggest.score, null);
  assertEquals(body.push.label, "Unavailable");
  assertEquals(body.push.score, null);
  assertEquals(body.fishability.label, "Unavailable");
  assertEquals(body.fishability.score, null);
  assertEquals(body.pushHistory.status, "unavailable");
  assertEquals(body.pushHistory.recentDailyReadsStatus, "unavailable");
  assertEquals(body.gauge, undefined);
  assertEquals(body.weather.provider, "OPEN_METEO");
  assertEquals(body.waterTemperature, undefined);
  assertEquals(body.conditionsWaterTemperature, undefined);
  assertMatch(body.safety.regulationReminder, /300 feet/i);
});

Deno.test("Betsie Coho snapshot uses weather-only Activity and honors its limited ceiling", async () => {
  let providerCalls = 0;
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=betsie&runId=betsie_fall_coho&localDate=2026-10-15&localTime=16:30&refreshAtUtc=2026-10-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      rivers: [BETSIE_RIVER_PROFILE],
      runs: [enabledBetsieCohoRun],
      fetchFn: async () => {
        providerCalls += 1;
        throw new Error(
          "weather offline",
        );
      },
      now: new Date("2026-10-15T20:30:00.000Z"),
      engineVersion: "test-engine",
      configVersion: "test-betsie-coho-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(providerCalls, 2);
  assertEquals(body.runStage.label, "Peak");
  assertEquals(body.fishInRiver.score, 30);
  assertEquals(body.fishInRiver.riverCeiling, 30);
  assertEquals(body.fishInRiver.historicalRunStrength, "limited");
  assertEquals(body.conditionsSuggest.label, "Unavailable");
  assertEquals(body.push.label, "Unavailable");
  assertEquals(body.fishability.label, "Unavailable");
  assertEquals(body.gauge, undefined);
  assertEquals(body.weather.provider, "OPEN_METEO");
  assertEquals(body.waterTemperature, undefined);
  assertMatch(body.safety.regulationReminder, /300 feet/i);
});

Deno.test("Betsie Steelhead snapshot uses weather-only Activity and honors its 70-point ceiling", async () => {
  let providerCalls = 0;
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=betsie&runId=betsie_fall_steelhead&localDate=2026-11-10&localTime=16:30&refreshAtUtc=2026-11-10T21:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      rivers: [BETSIE_RIVER_PROFILE],
      runs: [enabledBetsieSteelheadRun],
      fetchFn: async () => {
        providerCalls += 1;
        throw new Error(
          "weather offline",
        );
      },
      now: new Date("2026-11-10T21:30:00.000Z"),
      engineVersion: "test-engine",
      configVersion: "test-betsie-steelhead-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(providerCalls, 2);
  assertEquals(body.runStage.label, "Peak");
  assertEquals(body.fishInRiver.score, 70);
  assertEquals(body.fishInRiver.riverCeiling, 70);
  assertEquals(body.fishInRiver.historicalRunStrength, "moderate");
  assertEquals(body.conditionsSuggest.label, "Unavailable");
  assertEquals(body.push.label, "Unavailable");
  assertEquals(body.fishability.label, "Unavailable");
  assertEquals(body.gauge, undefined);
  assertEquals(body.weather.provider, "OPEN_METEO");
  assertEquals(body.waterTemperature, undefined);
  assertMatch(body.safety.regulationReminder, /300 feet/i);
});

Deno.test("snapshot exposes selected measured-water value and provenance", async () => {
  const source = PERE_MARQUETTE_RIVER_PROFILE.waterTemperatureSources[0];
  const conditionsSource = PERE_MARQUETTE_RIVER_PROFILE
    .waterTemperatureSources.find((candidate) =>
      candidate.sourceId === enabledRun.conditionsSuggest.temperatureSourceId
    )!;
  const temperatureObservations = [
    ["2026-09-17T19:30:00.000Z", 66],
    ["2026-09-19T19:30:00.000Z", 63],
    ["2026-09-20T18:30:00.000Z", 60.5],
    ["2026-09-20T19:30:00.000Z", 60],
  ].map(([observedAt, waterTempF]) => ({
    sourceId: source.sourceId,
    provider: source.provider,
    siteId: source.siteId,
    seriesId: source.seriesId,
    observedAt: String(observedAt),
    waterTempF: Number(waterTempF),
    source: "monitor_my_watershed_csv" as const,
  }));
  const conditionsTemperatureObservations = temperatureObservations.map((
    observation,
  ) => ({
    ...observation,
    sourceId: conditionsSource.sourceId,
    provider: conditionsSource.provider,
    siteId: conditionsSource.siteId,
    seriesId: conditionsSource.seriesId,
    waterTempF: observation.waterTempF - 1,
  }));
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      waterTemperatureObservationsBySource: {
        [source.sourceId]: temperatureObservations,
        [conditionsSource.sourceId]: conditionsTemperatureObservations,
      },
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.waterTemperature.sourceId, source.sourceId);
  assertEquals(body.waterTemperature.provider, "MONITOR_MY_WATERSHED");
  assertEquals(body.waterTemperature.waterTempF, 60.25);
  assertEquals(body.waterTemperature.isUpstreamFallback, false);
  assertEquals(body.freshness.waterTemperature, "fresh");
  assertEquals(
    body.conditionsWaterTemperature.sourceId,
    conditionsSource.sourceId,
  );
  assertEquals(body.conditionsWaterTemperature.waterTempF, 59.25);
  assertEquals(body.freshness.conditionsWaterTemperature, "fresh");
});

Deno.test("visible PM snapshot with seeded matching baseline returns Fishability available", async () => {
  const client = new MockClient();
  client.rows.river_run_gauge_baselines = [{
    river_id: "pere_marquette",
    metric: "flow_cfs",
    day_of_year: 263,
    baseline_version: enabledRun.baselineCoverage?.version,
    percentiles: {
      p10: 100,
      p25: 250,
      p40: 400,
      p65: 650,
      p85: 850,
      p90: 900,
    },
    band_data: {},
    sample_count: 40,
    distinct_years: 3,
    window_days: 14,
    source_notes: "test baseline",
  }];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "2026-07-08",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.gauge.band, "ideal");
  assertEquals(body.fishability.label === "Unavailable", false);
  assertEquals(body.fishability.score == null, false);
});

Deno.test("rate-limited snapshot returns 429", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient({ rateLimitAllowed: false }),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  assertEquals(response.status, 429);
  assertEquals((await json(response)).error, "rate_limited");
});

Deno.test("snapshot request for hidden PM returns deterministic error", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook",
    ),
    { runs: [disabledRun] },
  );
  assertEquals(response.status, 403);
  assertEquals((await json(response)).error, "river_run_hidden");
});

Deno.test("snapshot builds daily snapshot on cache miss and upserts it", async () => {
  const client = new MockClient();
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );

  assertEquals(response.status, 200);
  assert(
    client.upserts.some((item) =>
      item.table === "river_run_daily_progression_snapshots"
    ),
  );
});

Deno.test("daily snapshot built timestamp is deterministic from request timing", async () => {
  const client = new MockClient();
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);
  const dailyUpsert = client.upserts.find((item) =>
    item.table === "river_run_daily_progression_snapshots"
  );

  assertEquals(body.progressionSnapshotAt, "2026-09-20T20:30:00.000Z");
  assertEquals(
    dailyUpsert?.row.progression_snapshot_at,
    "2026-09-20T20:30:00.000Z",
  );
});

Deno.test("snapshot returns cached daily snapshot when present", async () => {
  const client = new MockClient();
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );

  assertEquals(response.status, 200);
  assertEquals(
    client.upserts.filter((item) =>
      item.table === "river_run_daily_progression_snapshots"
    ).length,
    0,
  );
});

Deno.test("snapshot builds condition refresh on cache miss and upserts it", async () => {
  const client = new MockClient();
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );

  assertEquals(response.status, 200);
  assert(
    client.upserts.some((item) =>
      item.table === "river_run_condition_refreshes"
    ),
  );
});

Deno.test("snapshot returns cached condition refresh when present", async () => {
  const client = new MockClient();
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [conditionRow()];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );

  assertEquals(response.status, 200);
  assertEquals(
    client.upserts.filter((item) =>
      item.table === "river_run_condition_refreshes"
    ).length,
    0,
  );
});

Deno.test("Push history reports supportive conditions active now", async () => {
  const client = new MockClient();
  const current = conditionRow();
  current.push = {
    ...current.push,
    score: 74,
    label: "Strong",
  };
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [current];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.pushHistory.status, "active_now");
  assertEquals(body.pushHistory.minimumSupportiveScore, 64);
  assertEquals(body.pushHistory.trackingStartDate, "2026-08-15");
  assertEquals(body.pushHistory.trackingEndDate, "2026-10-18");
  assertEquals(body.pushHistory.throughDate, "2026-09-20");
  assertEquals(
    body.pushHistory.recentDailyReads,
    missingPushHistoryReads("2026-09-19"),
  );
  assertEquals(body.pushHistory.todayReads.length, 1);
  assertEquals(body.pushHistory.currentWindow.label, "Strong");
  assertEquals(body.pushHistory.currentWindow.isCurrent, true);
  assertEquals(body.pushHistory.lastSupportiveConditions.score, 74);
  assertEquals(body.pushHistory.recentWindowReads.length, 24);
  assertEquals(body.pushHistory.recentWindowReads[0], {
    localDate: "2026-09-16",
    refreshSlot: "20:00",
    score: null,
    label: "No recorded read",
    status: "missing",
    startTime: "16:00",
    endTime: "20:00",
    isCurrent: false,
  });
  assertEquals(body.pushHistory.recentWindowReads.at(-1).isCurrent, true);
  assertEquals(body.pushHistory.recentWindowReads.at(-1).label, "Strong");
  assertEquals(body.pushHistory.recentWindowReads.at(-1).startTime, "12:00");
  assertEquals(body.pushHistory.recentWindowReads.at(-1).endTime, "16:00");
});

Deno.test("Push history backfills a stored read from the fourth day", async () => {
  const client = new MockClient();
  const current = conditionRow();
  const historical = conditionRow("2026-09-17");
  historical.push = {
    ...historical.push,
    score: 64,
    label: "Possible",
  };
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [historical, current];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.pushHistory.recentWindowReads.length, 24);
  assertEquals(
    body.pushHistory.recentWindowReads.find(
      (read: { localDate: string; refreshSlot: string }) =>
        read.localDate === "2026-09-17" && read.refreshSlot === "16:00",
    ),
    {
      localDate: "2026-09-17",
      refreshSlot: "16:00",
      conditionRefreshAt: "2026-09-17T20:10:00.000Z",
      score: 64,
      label: "Possible",
      startTime: "12:00",
      endTime: "16:00",
      isCurrent: false,
    },
  );
});

Deno.test("Push history stays anchored to the current period when its read is missing", async () => {
  const client = new MockClient();
  const current = conditionRow();
  current.push = {
    ...current.push,
    score: null,
    label: "Unavailable",
  };
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [current];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);
  const latest = body.pushHistory.recentWindowReads.at(-1);

  assertEquals(response.status, 200);
  assertEquals(body.pushHistory.recentWindowReads.length, 24);
  assertEquals(latest.localDate, "2026-09-20");
  assertEquals(latest.refreshSlot, "16:00");
  assertEquals(latest.startTime, "12:00");
  assertEquals(latest.endTime, "16:00");
  assertEquals(latest.status, "missing");
  assertEquals(latest.isCurrent, true);
});

Deno.test("the 21:00 Activity rollover cannot replace the 20:00 Push checkpoint", async () => {
  const client = new MockClient();
  const eightPm = conditionRow();
  eightPm.refresh_slot = "20:00";
  eightPm.condition_refresh_at = "2026-09-21T00:10:00.000Z";
  eightPm.push = { ...eightPm.push, score: 64, label: "Possible" };
  const activityRollover = conditionRow();
  activityRollover.refresh_slot = "21:00";
  activityRollover.condition_refresh_at = "2026-09-21T01:10:00.000Z";
  activityRollover.push = {
    ...activityRollover.push,
    score: 92,
    label: "Strong",
  };
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [eightPm, activityRollover];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=21:30&refreshAtUtc=2026-09-21T01:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);
  const latest = body.pushHistory.recentWindowReads.at(-1);

  assertEquals(response.status, 200);
  assertEquals(body.pushHistory.currentWindow, undefined);
  assertEquals(latest.refreshSlot, "20:00");
  assertEquals(latest.startTime, "16:00");
  assertEquals(latest.endTime, "20:00");
  assertEquals(latest.score, 64);
  assertEquals(latest.label, "Possible");
  assertEquals(latest.conditionRefreshAt, "2026-09-21T00:10:00.000Z");
  assertEquals(latest.isCurrent, true);
});

Deno.test("Push history survives engine and copy configuration changes when Push rules remain compatible", async () => {
  const client = new MockClient();
  const current = conditionRow();
  const validPrior = conditionRow("2026-09-16");
  validPrior.push = {
    ...validPrior.push,
    score: 64,
    label: "Possible",
  };
  const wrongConfig = conditionRow("2026-09-19");
  wrongConfig.config_version = "other-config";
  wrongConfig.push = {
    ...wrongConfig.push,
    score: 86,
    label: "Very strong",
  };
  const priorSeason = conditionRow("2025-09-19");
  priorSeason.push = {
    ...priorSeason.push,
    score: 86,
    label: "Very strong",
  };
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [
    current,
    wrongConfig,
    priorSeason,
    validPrior,
  ];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.pushHistory.status, "previously_recorded");
  assertEquals(body.pushHistory.lastSupportiveConditions, {
    localDate: "2026-09-19",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-09-19T20:10:00.000Z",
    score: 86,
    label: "Very strong",
  });
  assertEquals(body.pushHistory.recentDailyReadsStatus, "available");
  assertEquals(body.pushHistory.recentDailyReads[0], {
    localDate: "2026-09-19",
    status: "supportive_window",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-09-19T20:10:00.000Z",
    score: 86,
    label: "Very strong",
  });
  assertEquals(body.pushHistory.recentDailyReads[3], {
    localDate: "2026-09-16",
    status: "supportive_window",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-09-16T20:10:00.000Z",
    score: 64,
    label: "Possible",
  });
});

Deno.test("Push history is honest when no supportive condition has been recorded", async () => {
  const client = new MockClient();
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [conditionRow()];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.pushHistory.status, "none_recorded");
  assertEquals(body.pushHistory.lastSupportiveConditions, undefined);
  assertEquals(
    body.pushHistory.recentDailyReads,
    missingPushHistoryReads("2026-09-19"),
  );
});

Deno.test("Push and supportive history wait for the migration", async () => {
  const client = new MockClient();
  client.rows.river_run_daily_progression_snapshots = [dailyRow("2026-08-10")];
  client.rows.river_run_condition_refreshes = [conditionRow("2026-08-10")];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-10&localTime=16:30&refreshAtUtc=2026-08-10T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.push.score, null);
  assertEquals(body.push.label, "Waiting for migration");
  assert(body.push.headline.includes("river entry has not started"));
  assertEquals(body.push.headline.includes("August 15, 2026"), false);
  assertEquals(body.pushHistory.status, "not_started");
  assertEquals(body.pushHistory.lastSupportiveConditions, undefined);
  assertEquals(body.pushHistory.recentDailyReadsStatus, "available");
  assertEquals(body.pushHistory.recentDailyReads, []);
  assertEquals(
    body.dataQuality.reasonCodes.includes("data_quality_limited"),
    false,
  );
});

Deno.test("Push history starts empty on the first tracking date and adds that date the next day", async () => {
  const firstDayClient = new MockClient();
  firstDayClient.rows.river_run_daily_progression_snapshots = [
    dailyRow("2026-08-15"),
  ];
  firstDayClient.rows.river_run_condition_refreshes = [
    conditionRow("2026-08-15"),
  ];
  const firstDayResponse = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => firstDayClient,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const firstDayBody = await json(firstDayResponse);
  assertEquals(firstDayBody.pushHistory.recentDailyReads, []);

  const secondDayClient = new MockClient();
  secondDayClient.rows.river_run_daily_progression_snapshots = [
    dailyRow("2026-08-16"),
  ];
  secondDayClient.rows.river_run_condition_refreshes = [
    conditionRow("2026-08-16"),
    conditionRow("2026-08-15"),
  ];
  const secondDayResponse = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-16&localTime=16:30&refreshAtUtc=2026-08-16T20:30:00.000Z",
    ),
    {
      createAdminClient: () => secondDayClient,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const secondDayBody = await json(secondDayResponse);
  assertEquals(secondDayBody.pushHistory.recentDailyReads, [{
    localDate: "2026-08-15",
    status: "no_supportive_window",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-08-15T20:10:00.000Z",
    score: 50,
    label: "Neutral",
  }]);
});

Deno.test("Push and supportive history stop after the configured run end", async () => {
  const client = new MockClient();
  const prior = conditionRow("2026-10-17");
  prior.push = { ...prior.push, score: 75, label: "Strong" };
  client.rows.river_run_daily_progression_snapshots = [dailyRow("2026-10-28")];
  client.rows.river_run_condition_refreshes = [
    conditionRow("2026-10-28"),
    prior,
  ];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-10-28&localTime=16:30&refreshAtUtc=2026-10-28T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.push.score, null);
  assertEquals(body.push.label, "Migration complete");
  assertEquals(body.pushHistory.status, "complete");
  assertEquals(body.pushHistory.lastSupportiveConditions, undefined);
  assertEquals(body.pushHistory.recentDailyReadsStatus, "available");
  assertEquals(body.pushHistory.recentDailyReads[0], {
    localDate: "2026-10-18",
    status: "missing",
    score: null,
    label: "No recorded read",
  });
  assertEquals(body.pushHistory.recentDailyReads[1], {
    localDate: "2026-10-17",
    status: "supportive_window",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-10-17T20:10:00.000Z",
    score: 75,
    label: "Strong",
  });
});

Deno.test("Push history failure does not make the current snapshot unavailable", async () => {
  const client = new MockClient({ historyReadError: true });
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [conditionRow()];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.pushHistory.status, "unavailable");
  assertEquals(body.pushHistory.recentDailyReadsStatus, "available");
  assertEquals(body.pushHistory.recentDailyReads.length, 7);
  assertEquals(body.push.label, conditionRow().push.label);
});

Deno.test("recent daily Push history failure is isolated from today's Push read", async () => {
  const client = new MockClient({ recentHistoryReadError: true });
  client.rows.river_run_daily_progression_snapshots = [dailyRow()];
  client.rows.river_run_condition_refreshes = [conditionRow()];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.pushHistory.recentDailyReadsStatus, "unavailable");
  assertEquals(body.pushHistory.recentDailyReads, []);
  assertEquals(body.push.label, conditionRow().push.label);
  assertEquals(body.push.score, conditionRow().push.score);
});

Deno.test("Push history exposes each completed day's strongest supportive window", async () => {
  const client = new MockClient();
  const reads = [
    ["2026-08-29", 42, "No clear push"],
    ["2026-08-28", 21, "Weak"],
    ["2026-08-27", 63, "Possible"],
    ["2026-08-26", 81, "Strong"],
    ["2026-08-25", 100, "Very strong"],
    ["2026-08-24", 42, "No clear push"],
    ["2026-08-23", 63, "Possible"],
    ["2026-08-22", 21, "Weak"],
  ] as const;
  const storedReads = reads.map(([localDate, score, label]) => {
    const row = conditionRow(localDate);
    row.push = { ...row.push, score, label };
    return row;
  });
  const earlierAugust29Read = conditionRow("2026-08-29");
  earlierAugust29Read.push = {
    ...earlierAugust29Read.push,
    score: 81,
    label: "Strong",
  };
  earlierAugust29Read.refresh_slot = "12:00";
  earlierAugust29Read.condition_refresh_at = "2026-08-29T16:10:00.000Z";
  storedReads[0].refresh_slot = "20:00";
  storedReads[0].condition_refresh_at = "2026-08-29T23:59:00.000Z";

  client.rows.river_run_daily_progression_snapshots = [
    dailyRow("2026-08-30"),
  ];
  client.rows.river_run_condition_refreshes = [
    conditionRow("2026-08-30"),
    earlierAugust29Read,
    ...storedReads,
  ];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-30&localTime=16:30&refreshAtUtc=2026-08-30T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(
    body.pushHistory.recentDailyReads.map(
      (read: { localDate: string }) => read.localDate,
    ),
    [
      "2026-08-29",
      "2026-08-28",
      "2026-08-27",
      "2026-08-26",
      "2026-08-25",
      "2026-08-24",
      "2026-08-23",
    ],
  );
  assertEquals(body.pushHistory.recentDailyReads[0], {
    localDate: "2026-08-29",
    status: "supportive_window",
    refreshSlot: "12:00",
    conditionRefreshAt: "2026-08-29T16:10:00.000Z",
    score: 81,
    label: "Strong",
  });
  assertEquals(body.pushHistory.recentDailyReads[1], {
    localDate: "2026-08-28",
    status: "no_supportive_window",
    refreshSlot: "16:00",
    conditionRefreshAt: "2026-08-28T20:10:00.000Z",
    score: 21,
    label: "Weak",
  });
  assertEquals(
    body.pushHistory.recentDailyReads.some(
      (read: { localDate: string }) => read.localDate === "2026-08-22",
    ),
    false,
  );
});

function conditionsBaselineRow() {
  return {
    river_id: "pere_marquette",
    run_id: "pere_marquette_fall_chinook",
    checkpoint_id: "river_start",
    reference_day_of_year: 227,
    observation_start_day_of_year: 209,
    baseline_version: enabledRun.conditionsSuggest.baselineVersion,
    gauge_metric: "flow_cfs",
    gauge_site_id: "04122500",
    temperature_source_id: enabledRun.conditionsSuggest.temperatureSourceId,
    component_samples: {
      gaugeAbsoluteRise: [0, 200, 400, 600, 800],
      gaugeRelativeRisePct: [0, 20, 40, 60, 80],
      meanWaterTempF: [50, 55, 60, 65, 70],
      waterCoolingF: [-5, 0, 5, 10, 15],
    },
    historical_samples: [10, 30, 50, 70, 90].map((
      evidenceIndex,
      index,
    ) => ({
      year: 2021 + index,
      usableDays: 18,
      gaugeAbsoluteRise: index * 200,
      gaugeRelativeRisePct: index * 20,
      meanWaterTempF: 70 - index * 5,
      waterCoolingF: -5 + index * 5,
      gaugeResponsePercentile: 10 + index * 20,
      waterTemperaturePercentile: 10 + index * 20,
      evidenceIndex,
    })),
    index_percentiles: { p10: 18, p25: 30, p75: 70, p90: 82 },
    distinct_years: 5,
    expected_days: 18,
    minimum_usable_days: 15,
    source_notes: "Fixture.",
  };
}

function completedConditionsRows() {
  return Array.from({ length: 18 }, (_, index) => {
    const day = addDays("2026-07-28", index);
    const row = conditionRow(day);
    return {
      ...row,
      source_metrics: {
        ...row.source_metrics,
        gauge: {
          ...row.source_metrics.gauge,
          value: 500 + index * 20,
        },
        waterTemperature: {
          ...row.source_metrics.waterTemperature,
          waterTempF: 64 - index * 0.4,
        },
        conditionsWaterTemperature: {
          ...row.source_metrics.conditionsWaterTemperature,
          waterTempF: 64 - index * 0.4,
        },
      },
      freshness: {
        ...row.freshness,
        gauge: "fresh",
        waterTemperature: "fresh",
        conditionsWaterTemperature: "fresh",
      },
    };
  });
}

Deno.test("Conditions Suggest retains compatible prior-day evidence across engine and copy revisions", async () => {
  const client = new MockClient();
  const historicalRows = completedConditionsRows().map((row) => ({
    ...row,
    engine_version: "older-engine",
    config_version: "older-copy-config",
  }));
  const incompatibleReplacement = {
    ...historicalRows.at(-1)!,
    condition_refresh_at: "2026-08-14T20:11:00.000Z",
    engine_version: "newer-engine",
    config_version: "newer-config",
    source_metrics: {
      ...historicalRows.at(-1)!.source_metrics,
      conditionsWaterTemperature: {
        ...historicalRows.at(-1)!.source_metrics.conditionsWaterTemperature,
        sourceId: "different-temperature-source",
      },
    },
  };
  client.rows.river_run_condition_refreshes = [
    ...historicalRows,
    incompatibleReplacement,
  ];
  client.rows.river_run_conditions_suggest_baselines = [
    conditionsBaselineRow(),
  ];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.conditionsSuggest.usableDays, 18);
  assertEquals(body.conditionsSuggest.label, "Typical");
  assertEquals(body.conditionsSuggest.checkpointId, "river_start");
  assert(
    client.filters.some((filter) =>
      filter.table === "river_run_condition_refreshes" &&
      filter.column === "local_date" &&
      filter.op === "gte" &&
      filter.value === "2026-07-28"
    ),
  );
  assert(
    client.filters.some((filter) =>
      filter.table === "river_run_condition_refreshes" &&
      filter.column === "local_date" &&
      filter.op === "lte" &&
      filter.value === "2026-08-14"
    ),
  );
});

Deno.test("Conditions Suggest reads canonical Timing observations without scored history rows", async () => {
  const client = new MockClient();
  client.rows.river_run_timing_observations = completedConditionsRows().map(
    (row) => ({
      river_id: row.river_id,
      run_id: row.run_id,
      local_date: row.local_date,
      refresh_slot: row.refresh_slot,
      observation_at: row.condition_refresh_at,
      gauge_metric: row.source_metrics.gauge.primaryMetric,
      gauge_site_id: row.source_metrics.gauge.siteId,
      gauge_value: row.source_metrics.gauge.value,
      gauge_freshness: "fresh",
      temperature_source_id:
        row.source_metrics.conditionsWaterTemperature.sourceId,
      water_temp_f: row.source_metrics.conditionsWaterTemperature.waterTempF,
      temperature_freshness: "fresh",
      reason_codes: [],
      provenance: { kind: "canonical_test" },
    }),
  );
  client.rows.river_run_conditions_suggest_baselines = [
    conditionsBaselineRow(),
  ];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "new-engine",
      configVersion: "new-copy-config",
    },
  );
  const body = await json(response);

  assertEquals(body.conditionsSuggest.usableDays, 18);
  assertEquals(body.conditionsSuggest.label, "Typical");
});

Deno.test("endpoint keeps the checkpoint locked between transition dates", async () => {
  const client = new MockClient();
  client.rows.river_run_condition_refreshes = completedConditionsRows();
  client.rows.river_run_conditions_suggest_baselines = [
    conditionsBaselineRow(),
  ];

  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-18&localTime=16:30&refreshAtUtc=2026-08-18T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.conditionsSuggest.candidateLabel, "Typical");
  assertEquals(body.conditionsSuggest.label, "Typical");
  assertEquals(body.conditionsSuggest.checkpointId, "river_start");
  assertEquals(body.conditionsSuggest.cutoffDate, "2026-08-14");
});

Deno.test("absent completed evidence produces Insufficient evidence", async () => {
  const client = new MockClient();
  client.rows.river_run_conditions_suggest_baselines = [
    conditionsBaselineRow(),
  ];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-08-15&localTime=16:30&refreshAtUtc=2026-08-15T20:30:00.000Z",
    ),
    {
      createAdminClient: () => client,
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.conditionsSuggest.label, "Insufficient evidence");
  assert(
    body.conditionsSuggest.reasonCodes.includes(
      "conditions_missing_checkpoint_gauge",
    ),
  );
  assertEquals(body.dataQuality.label, "Limited");
});

Deno.test("snapshot response includes quality, safety, freshness, and versions", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      seasonalContextsByMetric: {
        flow_cfs: {
          average: 540,
          p10: 400,
          p25: 470,
          median: 540,
          p75: 630,
          p90: 800,
          historicalYears: 87,
          sampleCount: 609,
          availableWindowDays: 7,
          windowRadiusDays: 3,
          windowStartMonthDay: "09-17",
          windowEndMonthDay: "09-23",
          recordKind: "long_term",
          baselineVersion: "test-live-baseline",
          source: "usgs_statistics",
        },
        gage_height_ft: null,
        water_temp_f: null,
      },
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assert(body.dataQuality);
  assert(body.safety);
  assert(
    body.safety.activityDisclaimer.includes(
      "not wading or boating safety",
    ),
  );
  assert(body.freshness);
  assert(body.riverConditions);
  assertEquals(body.riverConditions.riverId, "pere_marquette");
  assertEquals(body.riverConditions.metrics.length, 3);
  assertEquals(
    body.riverConditions.metrics.find((metric: { metric: string }) =>
      metric.metric === "flow_cfs"
    ).seasonalContext.average,
    540,
  );
  assertEquals(body.engineVersion, "test-engine");
  assertEquals(body.configVersion, "test-config");
});

Deno.test("snapshot treats omitted weather_available with valid weather data as available", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.freshness.weather, "fresh");
});

Deno.test("snapshot resolves audited Fishability band without a seasonal baseline row", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.gauge.band, "ideal");
});

Deno.test("missing 24-hour trend caps but does not erase audited Fishability", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.fishability.score, 69);
  assertEquals(body.fishability.label, "Fishable");
  assert(
    body.fishability.reasonCodes.includes("fishability_unknown_trend_cap"),
  );
  assertEquals(body.dataQuality.label, "Limited");
});

Deno.test("direct Push stays Neutral when robust hydraulic windows are unresolved", async () => {
  const source = PERE_MARQUETTE_RIVER_PROFILE.waterTemperatureSources[0];
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      waterTemperatureObservationsBySource: {
        [source.sourceId]: [{
          sourceId: source.sourceId,
          provider: source.provider,
          siteId: source.siteId,
          seriesId: source.seriesId,
          observedAt: "2026-09-20T19:30:00.000Z",
          waterTempF: 61,
          source: "monitor_my_watershed_csv",
        }],
      },
      weatherSnapshot: envData,
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.push.score, 50);
  assertEquals(body.push.label, "Neutral");
  assertEquals(body.push.directSignals.hydraulic.phase, "neutral");
});

Deno.test("live weather fallback success normalizes precipitation and lows", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      fetchFn: async () => ({
        ok: true,
        json: async () => ({
          timezone: "America/Detroit",
          hourly: {
            time: Array.from(
              { length: 72 },
              (_, index) =>
                new Date(
                  Date.parse("2026-09-17T21:00:00.000Z") + index * 3600_000,
                )
                  .toISOString(),
            ),
            precipitation: Array.from({ length: 72 }, () => 0.01),
            cloud_cover: Array.from({ length: 72 }, () => 75),
            shortwave_radiation: Array.from(
              { length: 72 },
              (_, index) => index % 24 >= 10 && index % 24 <= 16 ? 350 : 80,
            ),
          },
          daily: {
            time: ["2026-09-17", "2026-09-18", "2026-09-19", "2026-09-20"],
            precipitation_probability_max: [10, 20, 30, 40],
          },
        }),
      }),
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(body.freshness.weather, "fresh");
  assertEquals(body.weather.rain72hIn, 0.72);
  assertEquals(body.activity.blocks.length, 4);
  assertEquals(body.activity.targetDayLabel, "Today");
  assertEquals(body.activity.confidence, "Moderate");
  assertEquals(
    body.secondaryNote,
    "Forecast weather informs Activity Outlook only; Fishing Shape remains observation-led.",
  );
});

Deno.test("live weather fallback failure does not crash and yields missing weather behavior", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      gaugeObservations: [gaugeObservation],
      fetchFn: async () => ({ ok: false, json: async () => ({}) }),
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.freshness.weather, "missing");
  assertEquals(body.dataQuality.label, "Limited");
});

Deno.test("thrown provider failures degrade to unavailable inputs", async () => {
  const response = await handleRiverRunRequest(
    request(
      "/snapshot?riverId=pere_marquette&runId=pere_marquette_fall_chinook&localDate=2026-09-20&localTime=16:30&refreshAtUtc=2026-09-20T20:30:00.000Z",
    ),
    {
      createAdminClient: () => new MockClient(),
      runs: [enabledRun],
      fetchFn: async () => {
        throw new Error("provider offline");
      },
      engineVersion: "test-engine",
      configVersion: "test-config",
    },
  );
  const body = await json(response);

  assertEquals(response.status, 200);
  assertEquals(body.freshness.gauge, "missing");
  assertEquals(body.freshness.weather, "missing");
  assertEquals(body.push.label, "Unavailable");
  assertEquals(body.fishability.label, "Unavailable");
});

Deno.test("both winter phases are public while review endpoints still require owner access", async () => {
  const clientCapabilities = "winter-steelhead-review-v1";
  const createAdminClient = () =>
    new MockClient({ email: "brandonkentros@icloud.com" });
  const now = new Date("2027-02-09T18:00:00Z");
  const ids = [
    "salmon_ny",
    "lower_genesee",
    "oak_orchard",
    "oswego",
    "trail_creek",
    "clackamas",
    "north_umpqua",
    "umpqua_mainstem",
    "cowlitz",
  ];
  for (
    const [path, capability] of [
      ["/rivers", clientCapabilities],
      ["/rivers", ""],
      ["/review/rivers", ""],
      ["/review/rivers", clientCapabilities],
    ] as const
  ) {
    const response = await handleRiverRunRequest(
      request(path, { clientCapabilities: capability }),
      { createAdminClient, now },
    );
    assertEquals(response.status, 200);
    const body = await response.text();
    for (const id of ids) {
      assertEquals(
        body.includes(id + "_winter_steelhead"),
        true,
        id,
      );
    }
  }
  const path =
    "/review/snapshot?riverId=trail_creek&runId=trail_creek_winter_steelhead&presentationState=IN";
  const forbidden = await handleRiverRunRequestBase(
    request(path, { clientCapabilities }),
    { createAdminClient: () => new MockClient() },
  );
  assertEquals(forbidden.status, 403);
  for (const id of ids) {
    const response = await handleRiverRunRequestBase(
      request(
        "/review/snapshot?riverId=" + id + "&runId=" + id + "_winter_steelhead",
        { clientCapabilities },
      ),
      {
        createAdminClient,
        now,
        gaugeObservations: [],
        waterTemperatureObservationsBySource: {},
        weatherSnapshot: {},
        seasonalContextsByMetric: {
          flow_cfs: null,
          gage_height_ft: null,
          water_temp_f: null,
        },
        fetchFn: async () => new Response(null, { status: 503 }),
      },
    );
    const body = await json(response);
    assertEquals(response.status, 200, id + JSON.stringify(body.error));
    assertEquals(body.runId, id + "_winter_steelhead");
    assertEquals(body.activity.score, null);
    assertEquals(body.push.score, null);
    assertEquals(body.runStage.winterHoldingContext, ids.indexOf(id) < 4);
  }
});

Deno.test("Phase 1 public release on both client paths preserves active fall reads until winter starts", async () => {
  const now = new Date("2026-12-25T18:00:00Z");
  for (
    const clientCapabilities of ["", "river-run-noaa-v1,river-turbidity-v1"]
  ) {
    const catalog = await handleRiverRunRequestBase(
      request("/rivers", { clientCapabilities }),
      { publicEnabled: true, now, releasedRunIds: "all" },
    );
    const body = await catalog.text();
    for (
      const riverId of [
        "salmon_ny",
        "lower_genesee",
        "oak_orchard",
        "oswego",
        "trail_creek",
      ]
    ) {
      const runId = riverId + "_winter_steelhead";
      assert(body.includes(runId), runId);
      const trail = riverId === "trail_creek";
      if (!trail) assert(body.includes(riverId + "_fall_steelhead"));
      const response = await handleRiverRunRequestBase(
        request(
          "/snapshot?riverId=" + riverId + "&runId=" + runId +
            "&presentationState=" + (trail ? "IN" : "NY"),
          { clientCapabilities },
        ),
        {
          publicEnabled: true,
          now,
          createAdminClient: () => new MockClient(),
          weatherSnapshot: {},
          gaugeObservations: [],
          waterTemperatureObservationsBySource: {},
          fetchFn: async () => new Response(null, { status: 503 }),
        },
      );
      assertEquals(response.status, 200, runId);
      const data = await json(response);
      assertEquals(data.accessTier, "angler");
      assertEquals(data.runStage.stage, trail ? "building" : "pre_run");
      assertEquals(data.fishInRiver.score !== null, trail);
      if (!trail) {
        assertEquals(data.activity, null);
        assert(
          data.runStage.detail.includes(
            riverId === "oswego" ? "2027-01-11" : "2026-12-29",
          ),
        );
      }
    }
  }
});

Deno.test("Phase 2 public subscriber snapshots work without review and retain corridor exclusions", async () => {
  const now = new Date("2026-12-25T18:00:00Z");
  for (
    const clientCapabilities of [
      "",
      "river_run_umpqua_fall_v1,river-run-noaa-v1,river-turbidity-v1",
    ]
  ) {
    const deps = {
      publicEnabled: true,
      now,
      createAdminClient: () => new MockClient(),
      weatherSnapshot: {},
      gaugeObservations: [],
      waterTemperatureObservationsBySource: {},
      fetchFn: async () => new Response(null, { status: 503 }),
    };
    const catalog = await (await handleRiverRunRequestBase(
      request("/rivers", { clientCapabilities }),
      deps,
    )).text();
    for (const id of ["green", "puyallup", "bois_brule"]) {
      assert(!catalog.includes(id + "_winter_steelhead"));
    }
    for (
      const id of ["cowlitz", "clackamas", "north_umpqua", "umpqua_mainstem"]
    ) {
      const runId = id + "_winter_steelhead";
      assert(catalog.includes(runId));
      const response = await handleRiverRunRequestBase(
        request(
          "/snapshot?riverId=" + id + "&runId=" + runId +
            "&presentationState=" + (id === "cowlitz" ? "WA" : "OR"),
          { clientCapabilities },
        ),
        deps,
      );
      assertEquals(response.status, 200, id);
      const body = await json(response);
      assertEquals(body.accessTier, "angler");
      assertEquals(body.runId, runId);
      assert(body.runStage.winterEntry);
      assert(body.fishInRiver.score > 0);
      assertEquals(body.push.score, null);
      assertEquals(body.activity.score, null);
    }
  }
});

Deno.test("a missing winter score retries in the same slot after cooldown without changing the slot", async () => {
  const client = new MockClient();
  const run = RIVER_RUN_RUN_PROFILES.find((r) =>
    r.runId === "big_manistee_winter_steelhead"
  )!;
  const river = RIVER_RUN_RIVER_PROFILES.find((r) =>
    r.riverId === run.riverId
  )!;
  const query = "/snapshot?riverId=big_manistee&runId=" + run.runId;
  const read = async (
    minute: string,
    gaugeObservations: NormalizedGaugeObservation[],
  ) => {
    const response = await handleRiverRunRequest(request(query), {
      createAdminClient: () => client,
      now: new Date("2026-12-26T17:" + minute + ":00Z"),
      gaugeObservations,
      weatherSnapshot: {},
      seasonalContextsByMetric: { flow_cfs: null, water_temp_f: null },
      fetchFn: async () => new Response(null, { status: 503 }),
    });
    assertEquals(response.status, 200);
    return json(response);
  };
  const healthy = [{
    ...gaugeObservation,
    siteId: river.hydraulicSources[0].siteId,
    observedAt: "2026-12-26T17:00:00Z",
    flow_cfs: 1820,
    gage_height_ft: 8.84,
  }];
  const first = await read("01", []);
  assertEquals(first.fishability.score, null);
  assertEquals((await read("02", healthy)).fishability.score, null);
  const recovered = await read("07", healthy);
  assert(recovered.fishability.score > 0);
  assertEquals(first.refreshSlot, recovered.refreshSlot);
  const writes = client.upserts.filter((w) =>
    w.table === "river_run_condition_refreshes"
  );
  assertEquals(writes.length, 1);
  assertEquals(client.rows.river_run_condition_refreshes.length, 1);
  assertEquals(
    client.rows.river_run_condition_refreshes[0].condition_refresh_at,
    "2026-12-26T17:07:00.000Z",
  );
  const degraded = await read("15", []);
  assertEquals(degraded.fishability.score, recovered.fishability.score);
});

Deno.test("internal refresh detects unavailable scoring alongside fresh matching Gauge Read", async () => {
  const client = new MockClient();
  const run = RIVER_RUN_RUN_PROFILES.find((r) =>
    r.runId === "clackamas_fall_coho"
  )!;
  const river = RIVER_RUN_RIVER_PROFILES.find((r) =>
    r.riverId === run.riverId
  )!;
  const invoke = async (
    minute: string,
    gaugeObservations: NormalizedGaugeObservation[],
  ) =>
    await handleRiverRunRequest(
      request("/internal/refresh", {
        method: "POST",
        internalKey: "correct-internal-secret",
      }),
      {
        createAdminClient: () => client,
        internalSecret: "correct-internal-secret",
        runs: [run],
        now: new Date("2026-12-26T17:" + minute + ":00Z"),
        gaugeObservations,
        weatherSnapshot: {},
        seasonalContextsByMetric: { flow_cfs: null, water_temp_f: null },
        fetchFn: async () => new Response(null, { status: 503 }),
      },
    );
  await invoke("01", []);
  const observations = [{
    ...gaugeObservation,
    siteId: river.hydraulicSources[0].siteId,
    observedAt: "2026-12-26T17:00:00Z",
    flow_cfs: 4790,
    gage_height_ft: 26.67,
  }];
  const second = await invoke("02", observations);
  const report = await json(second);
  assertEquals(report.failedCount, 1);
  assertEquals(second.status, 503);
  assert(report.results[0].missingScores.includes("fishability"));
  const repaired = await invoke("08", observations);
  assertEquals(repaired.status, 200);
  assertEquals((await json(repaired)).results[0].missingScores, []);
});
