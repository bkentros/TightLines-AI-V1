export type RiverRunSeason = "spring" | "summer" | "fall" | "winter";

export type RiverRunSupportStatus = "beta" | "verified";

export type RiverRunPrimitiveDisplay = {
  modeledFlow?: true;
  score?: number | null;
  maximum?: number;
  riverCeiling?: number;
  label: string;
  headline?: string;
  whereToStart?: string;
  detail?: string;
  tip?: string;
  reasonCodes?: string[];
  copyVersion?: string;
};

export type RiverRunCatalogRun = {
  runId: string;
  displayName: string;
  species: string;
  season: RiverRunSeason;
  runType?: string;
  supportStatus?: RiverRunSupportStatus;
};

export type RiverRunCatalogRiver = {
  riverId: string;
  displayName: string;
  state: string;
  timezone?: string;
  runs: RiverRunCatalogRun[];
};

export type RiverRunCatalogState = {
  state: string;
  displayName?: string;
  rivers: RiverRunCatalogRiver[];
};

export type RiverRunCatalogResponse = {
  states: RiverRunCatalogState[];
};

export type RiverRunConditionsTimingLabel =
  | "Ahead"
  | "Typical"
  | "Delayed"
  | "Insufficient evidence";

export type RiverRunConditionsSuggestLabel =
  | RiverRunConditionsTimingLabel
  | "Not monitoring yet"
  | "Evaluating"
  | "Timing complete"
  | "Unavailable";

export type RiverRunConditionsCheckpointId =
  | "river_start"
  | "building_start"
  | "building_established"
  | "peak_start"
  | "peak_complete";

export type RiverRunConditionsSuggest =
  & Omit<
    RiverRunPrimitiveDisplay,
    "label"
  >
  & {
    label: RiverRunConditionsSuggestLabel;
    timingLabel?: RiverRunConditionsTimingLabel | null;
    candidateLabel?: RiverRunConditionsTimingLabel | null;
    checkpointId?: RiverRunConditionsCheckpointId;
    checkpointDate?: string;
    previousCheckpointId?: RiverRunConditionsCheckpointId;
    previousCheckpointDate?: string;
    previousTimingLabel?: RiverRunConditionsTimingLabel | null;
    cutoffDate?: string;
    observationStartDate?: string;
    nextCheckpointDate?: string;
    completedCheckpointCount?: number;
    currentIndex?: number | null;
    currentPercentile?: number | null;
    gaugeResponsePercentile?: number | null;
    waterTemperaturePercentile?: number | null;
    usableDays?: number;
    expectedDays?: number;
    coveragePercent?: number;
    historicalYears?: number;
    baselineVersion?: string;
    gaugeSiteId?: string;
    temperatureSourceId?: string;
  };

export type RiverRunStage = RiverRunPrimitiveDisplay & {
  stage?:
    | "pre_run"
    | "beginning"
    | "building"
    | "peak"
    | "tapering"
    | "ending"
    | "post_run";
  broadBuildingContext?: boolean;
  winterHoldingContext?: boolean;
  winterEntry?: boolean;
  weatherOnlyWinter?: boolean;
};

export type RiverRunSeasonalZone = {
  status: "not_started" | "active" | "complete";
  label: string;
  foundationReachIds: string[];
  earlyApproach?: {
    label: string;
    phase: "before_migration" | "beginning";
    accessRecommendation: false;
  };
  winterHoldingGuidance?: {
    preferredStartReachIds: string[];
    activityScopeCopy: string;
    allCorridorSectionsViable: true;
  };
  basis: "seasonal_calendar";
  orientationOnly: true;
};

export type RiverRunFishInRiver = RiverRunPrimitiveDisplay & {
  displayScore?: number;
  scoreIsApproximate?: boolean;
  historicalRunStrength?: "limited" | "moderate" | "strong";
  curveFraction?: number;
  curveDirection?: "rising" | "near_peak" | "falling" | "outside";
  winterHoldingContext?: boolean;
  handoffScore?: number;
};

export type RiverRunPush = RiverRunPrimitiveDisplay & {
  rulesVersion?: string;
  model?: "direct_event_state";
  evidenceConfidence?: "Standard" | "Lower";
  directSignals?: Partial<
    Record<"hydraulic" | "temperature", {
      level: 0 | 1 | 2 | 3;
      phase: "neutral" | "building" | "holding" | "fading";
      onsetAt?: string;
      ageHours?: number;
      baseline?: number;
      current?: number;
      peakChange?: number;
      retainedChange?: number;
      retentionFraction?: number;
      triggerWindowHours?: 12 | 24;
    }>
  >;
  components?: {
    hydraulicBase?: number;
    hydraulicAdjustment?: number;
    temperatureModifier?: number;
    rainModifier?: number;
    hydraulicState?: "low" | "normal" | "high" | "severe_high";
    temperatureState?:
      | "supportive"
      | "transitional_warm"
      | "too_warm"
      | "migration_barrier"
      | "cool_plateau"
      | "cold_active"
      | "cold_holding";
    rainRole?:
      | "precursor"
      | "partial_precursor"
      | "absorbed_by_gauge"
      | "suppressed_high_flow"
      | "dry"
      | "neutral"
      | "missing";
    appliedCaps?: number[];
  };
};

export type RiverRunFishability = RiverRunPrimitiveDisplay & {
  rulesVersion?: string;
  components?: {
    bandBase?: number;
    trendModifier?: number;
    appliedCaps?: number[];
  };
};

export type RiverRunActivity = RiverRunPrimitiveDisplay & {
  rulesVersion?: string;
  targetDate: string;
  targetDayLabel: "Today" | "Tomorrow";
  confidence: "Full" | "Moderate" | "Limited";
  conditionalPresence: boolean;
  blocks: Array<{
    id: string;
    label: string;
    score: number;
    activityLabel: string;
    positiveDriver: string;
    limitingFactor: string;
    cloudCoverPct: number | null;
    precipitationIn: number | null;
    status?: "upcoming" | "current" | "ended";
    lockedAt?: string | null;
  }>;
};

export type RiverRunGauge = {
  provider?: string;
  siteId?: string;
  primaryMetric?: string;
  observedAt?: string;
  value?: number | null;
  band?: string | null;
  trend?: string | null;
  absoluteChange24h?: number | null;
  percentChange24h?: number | null;
};

export type RiverRunWeather = {
  provider?: "OPEN_METEO";
  evidenceType?: "modeled_grid";
  weatherPointId?: string;
  rain24hIn?: number | null;
  rain48hIn?: number | null;
  rain72hIn?: number | null;
  forecastDaily?: unknown[];
  hourlyActivityWeather?: unknown[];
};

export type RiverRunWaterTemperature = {
  provider?: string;
  sourceId?: string;
  siteId?: string;
  seriesId?: string;
  observedAt?: string;
  waterTempF?: number | null;
  trend?: string;
  sourceType?: string;
  isUpstreamFallback?: boolean;
  attribution?: string;
};

export type RiverRunLiveMetricId =
  | "flow_cfs"
  | "gage_height_ft"
  | "water_temp_f"
  | "turbidity_fnu";

export type RiverRunLiveSeasonalContext = {
  average: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  comparisonLabel?: string;
  historicalYears: number;
  sampleCount: number;
  availableWindowDays: number;
  windowRadiusDays: 0 | 3;
  windowStartMonthDay: string;
  windowEndMonthDay: string;
  recordKind: "long_term" | "recent";
  baselineVersion: string;
  source:
    | "usgs_statistics"
    | "monitor_my_watershed_history"
    | "usgs_approved_exact_date_archive"
    | "usgs_approved_calendar_window_archive"
    | "state_agency_calendar_window_archive"
    | "usgs_approved_fixed_period_archive"
    | "usgs_approved_field_measurement_archive";
};

export type RiverRunLiveConditionMetric = {
  metric: RiverRunLiveMetricId;
  label: string;
  value: number | null;
  unit: "CFS" | "ft" | "°F" | "FNU";
  observedAt?: string;
  freshness: "fresh" | "delayed" | "older_than_24h" | "missing";
  approvalStatus?: string;
  qualifier?: string;
  sourceId: string;
  provider:
    | "USGS"
    | "MONITOR_MY_WATERSHED"
    | "NOAA_NDBC"
    | "WA_ECOLOGY"
    | "NOAA_NWM";
  stationName: string;
  siteId: string;
  representedReach: string;
  attribution: string;
  trend24h: {
    direction:
      | "rising"
      | "falling"
      | "increasing"
      | "decreasing"
      | "warming"
      | "cooling"
      | "stable"
      | "unknown";
    delta: number | null;
    percentDelta: number | null;
    comparisonObservedAt?: string;
  };
  seasonalContext?: RiverRunLiveSeasonalContext;
};

export type RiverRunLiveConditions = {
  riverId: string;
  status: "available" | "partial" | "unavailable";
  refreshedAt: string;
  localDate: string;
  refreshSlot: string;
  metrics: RiverRunLiveConditionMetric[];
  limitation: string;
  dataVersion: string;
};

export type RiverRunFishCounts = {
  status: "available" | "stale" | "unavailable";
  sourceId: string;
  provider:
    | "WDFW_ESCAPEMENT"
    | "TACOMA_POWER"
    | "INDIANA_DNR_TABLEAU"
    | "WISCONSIN_DNR_ROOT"
    | "WISCONSIN_DNR_BESADNY"
    | "WISCONSIN_DNR_BRULE"
    | "ODFW_WINCHESTER";
  facilityName: string;
  observationType:
    | "hatchery_return"
    | "ladder_passage"
    | "weir_passage"
    | "trap_recovery"
    | "separator_recovery";
  species:
    | "chinook_salmon"
    | "coho_salmon"
    | "steelhead"
    | "lake_run_brown_trout";
  period: "weekly" | "season_to_date";
  adultTotal: number | null;
  jackTotal: number | null;
  observedTotal: number | null;
  originBreakdown?: {
    wildTotal: number;
    hatcheryTotal: number;
  };
  observedThrough?: string;
  reportDate?: string;
  reportFinal?: boolean;
  sourceCheckedAt?: string;
  sourceCheckFailed?: boolean;
  freshness: "fresh" | "stale" | "missing";
  preliminary: boolean;
  categoriesIncluded: string[];
  operatingDays?: number;
  sourceUrl: string;
  attribution: string;
  representedReach: string;
  limitation: string;
  unavailableReason?:
    | "not_configured"
    | "not_reported"
    | "provider_failed"
    | "parser_changed";
  dataVersion: string;
};

export type RiverRunFreshness = {
  gauge?: string;
  weather?: string;
  waterTemperature?: string;
  conditionsWaterTemperature?: string;
  conditionsSuggestDaysUsable?: number;
};

export type RiverRunDataQuality = {
  label: "Fresh" | "Partial" | "Stale" | "Limited";
  reasonCodes?: string[];
};

export type RiverRunInterpretationNote = {
  headline: string;
  detail?: string;
  reasonCodes?: string[];
};

export type RiverRunSafety = {
  regulationReminder: string;
  gaugeBasis: string;
  activityDisclaimer: string;
};

export type RiverRunPushHistory = {
  status:
    | "not_started"
    | "active_now"
    | "previously_recorded"
    | "none_recorded"
    | "unavailable"
    | "complete";
  minimumSupportiveScore: number;
  trackingStartDate: string;
  trackingEndDate: string;
  throughDate: string;
  recentDailyReadsStatus?: "available" | "unavailable";
  recentDailyReads?: Array<{
    localDate: string;
    status:
      | "supportive_window"
      | "no_supportive_window"
      | "missing";
    refreshSlot?: string;
    conditionRefreshAt?: string;
    score: number | null;
    label: string;
  }>;
  todayReadsStatus?: "available" | "unavailable";
  todayReads?: RiverRunPushWindowRead[];
  recentWindowReads?: RiverRunPushWindowRead[];
  currentWindow?: RiverRunPushWindowRead;
  lastSupportiveConditions?: {
    localDate: string;
    refreshSlot: string;
    conditionRefreshAt: string;
    score: number;
    label: string;
  };
};

export type RiverRunPushWindowRead = {
  localDate: string;
  refreshSlot: string;
  conditionRefreshAt?: string;
  startTime: string;
  endTime: string;
  score: number | null;
  label: string;
  status?: "recorded" | "missing";
  isCurrent: boolean;
};

export type RiverRunModeledConditions = {
  push?: RiverRunPush;
  pushHistory?: RiverRunPushHistory;
  reaches: Array<{
    name: string;
    modelReachId: number;
    asOf: string | null;
    estimatedCfs: number | null;
    seasonalLabel: "Below typical" | "Near typical" | "Above typical" | null;
    trend: "Rising" | "Steady" | "Falling" | "Variable" | null;
    typicalRangeCfs?: readonly [number, number] | null;
    changeCfs?: number | null;
    percentChange?: number | null;
    pushState:
      | "possible_push"
      | "fresh_flow_rise"
      | "no_fresh_rise"
      | "unavailable"
      | "outside_window";
  }>;
};

export type RiverRunSnapshotResponse = {
  riverId: string;
  runId: string;
  presentation?: {
    state: string;
    displayName?: string;
    defaultReachId?: string;
    foundationReachIds?: string[];
    regulationReminderCopy: string;
  };
  localDate: string;
  timezone: string;
  progressionSnapshotAt: string;
  conditionRefreshAt: string;
  refreshSlot: string;
  progressionExpiresAt: string;
  nextConditionRefreshAt: string;
  runStage: RiverRunStage;
  seasonalZone?: RiverRunSeasonalZone;
  conditionsSuggest: RiverRunConditionsSuggest;
  push: RiverRunPush;
  pushHistory: RiverRunPushHistory;
  fishability: RiverRunFishability;
  activity?: RiverRunActivity | null;
  fishInRiver: RiverRunFishInRiver;
  riverConditions?: RiverRunLiveConditions;
  modeledConditions?: RiverRunModeledConditions;
  fishCounts?: RiverRunFishCounts;
  gauge?: RiverRunGauge | null;
  weather?: RiverRunWeather | null;
  waterTemperature?: RiverRunWaterTemperature | null;
  conditionsWaterTemperature?: RiverRunWaterTemperature | null;
  freshness: RiverRunFreshness;
  dataQuality: RiverRunDataQuality;
  interpretationNote?: RiverRunInterpretationNote | null;
  secondaryNote?: string;
  safety: RiverRunSafety;
  engineVersion: string;
  configVersion: string;
  accessTier?: "angler" | "free_trial";
};
