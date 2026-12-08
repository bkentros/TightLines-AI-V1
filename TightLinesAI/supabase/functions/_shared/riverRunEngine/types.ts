import type { RiverRunReasonCode } from "./copy/reasonCodes.ts";
export type { RiverRunReasonCode } from "./copy/reasonCodes.ts";

export type USStateCode =
  | "AL"
  | "AK"
  | "AZ"
  | "AR"
  | "CA"
  | "CO"
  | "CT"
  | "DE"
  | "FL"
  | "GA"
  | "HI"
  | "ID"
  | "IL"
  | "IN"
  | "IA"
  | "KS"
  | "KY"
  | "LA"
  | "ME"
  | "MD"
  | "MA"
  | "MI"
  | "MN"
  | "MS"
  | "MO"
  | "MT"
  | "NE"
  | "NV"
  | "NH"
  | "NJ"
  | "NM"
  | "NY"
  | "NC"
  | "ND"
  | "OH"
  | "OK"
  | "OR"
  | "PA"
  | "RI"
  | "SC"
  | "SD"
  | "TN"
  | "TX"
  | "UT"
  | "VT"
  | "VA"
  | "WA"
  | "WV"
  | "WI"
  | "WY"
  | "DC";

/**
 * Stable snake_case evidence region shared by a river and its biology profile.
 * Regions are deliberately open-ended so onboarding a new U.S. region does not
 * require weakening validation or changing the configuration schema.
 */
export type RiverRunRegion = string;
export type Season = "spring" | "summer" | "fall" | "winter";

export type RiverRunSpecies =
  | "chinook_salmon"
  | "coho_salmon"
  | "steelhead"
  | "skamania"
  | "lake_run_brown_trout"
  | "atlantic_salmon";

export type RunType =
  | "fall_spawn"
  | "fall_repeat_spawn"
  | "fall_entry"
  | "winter_run"
  | "spring_spawn"
  | "summer_run"
  | "holding";

export type MovementEngineId =
  | "fall_cooling"
  | "fall_repeat_spawner_cooling"
  | "fall_entry_cooling"
  | "spring_warming"
  | "winter_thaw"
  | "summer_cooling"
  | "stable_cool_holding";

export type RiverMetric = "flow_cfs" | "gage_height_ft";
export type GaugeProvider = "USGS";
export type TemperatureProvider =
  | "USGS"
  | "MONITOR_MY_WATERSHED"
  | "NOAA_NDBC";
export type SupportStatus = "beta" | "verified";
export type ReachQuality = "good" | "acceptable" | "limited";
export type TemperatureSourceType =
  | "same_gauge"
  | "nearby_gauge"
  | "adjusted_reference_gauge"
  | "receiving_water"
  | "unavailable";

export type FishabilityBandSource = "audited_absolute";
export type FlowBand =
  | "very_low"
  | "low"
  | "normal_fishable"
  | "ideal"
  | "high_fishable"
  | "very_high"
  | "blown_out";
export type GaugeFreshness = "fresh" | "stale" | "missing" | "older_than_24h";
export type WeatherFreshness = "fresh" | "stale" | "missing";
export type RawRainSignal =
  | "missing_rain_data"
  | "dry"
  | "light_rain"
  | "meaningful_rain"
  | "strong_rain"
  | "heavy_rain";
export type RawFlowTrendSignal =
  | "unknown"
  | "falling"
  | "stable"
  | "rising"
  | "meaningful_rise"
  | "sharp_rise";
export type RawTemperatureTrendSignal =
  | "neutral_missing"
  | "strong_cooling"
  | "cooling"
  | "neutral"
  | "warming"
  | "strong_warming";

/** A robust, trailing four-hour median used by the direct Push event model. */
export type DirectEventSample = {
  windowEndAt: string;
  value: number;
  observationCount: number;
};
export type RunStage =
  | "pre_run"
  | "beginning"
  | "building"
  | "peak"
  | "tapering"
  | "ending"
  | "post_run";

export type PrimitiveDisplay = {
  label: string;
  score?: number | null;
  headline: string;
  whereToStart?: string;
  detail: string;
  tip: string;
  reasonCodes: RiverRunReasonCode[];
  copyVersion?: string;
};

export type RiverConditionDataCapability =
  | { status: "available" }
  | {
    status: "unavailable";
    notes: string;
  };

export type PrimitiveUnavailableReason =
  | "no_accepted_hydraulic_source"
  | "no_accepted_water_temperature_source"
  | "no_accepted_hydraulic_or_water_temperature_source"
  | "no_accepted_historical_baseline"
  | "no_accepted_activity_calibration"
  | "not_applicable_to_holding";

export type PrimitiveCapability =
  | { status: "available" }
  | {
    status: "unavailable";
    reason: PrimitiveUnavailableReason;
    notes: string;
    publicCopy?: {
      headline: string;
      detail: string;
      tip: string;
    };
  };

export type RiverRunPrimitiveCapabilities = {
  /** Public seasonal phase card. */
  migrationStage: PrimitiveCapability;
  /** Public conditional responsiveness card. */
  activity: PrimitiveCapability;
  /** Public approximate seasonal-presence card. */
  fishInRiver: PrimitiveCapability;
  /** Public hydraulic presentation-shape card. */
  fishability: PrimitiveCapability;
  /** Legacy/internal observed timing signal retained during migration. */
  migrationTiming: PrimitiveCapability;
  /** Legacy/internal observed movement signal retained during migration. */
  push: PrimitiveCapability;
};

export type ActivityRules = {
  version: string;
  profile:
    | "chinook_fall_reaction"
    | "coho_fall_reaction"
    | "steelhead_feeding"
    | "brown_trout_fall_reaction"
    | "steelhead_winter_holding"
    | "brown_trout_winter_holding";
  /** Defaults to observed_river. Weather-only rules never infer river state. */
  dataMode?: "observed_river" | "weather_only";
  /** Winter holding only: measured water when available, otherwise an explicitly limited multi-day air-temperature context. */
  winterTemperatureMode?: "measured_water" | "air_temperature_proxy";
  /**
   * Optional fail-closed contract for reach-scoped observed models. Full
   * scoring still requires weather, temperature, and hydraulics; this policy
   * additionally prevents a weather-less or entirely unmeasured river read
   * from being presented as a scored outlook.
   */
  minimumInputContract?: "adaptive" | "weather_and_one_measured_river_input";
  /** Audited evidence ceiling used when a scored model intentionally omits a major measured driver. */
  confidenceCeiling?: "Limited";
  /** Explicit reach/source eligibility; required when river-level sources exist but a run uses weather-only Activity. */
  inputReach?: {
    reachIds: string[];
    hydraulicSourceIds: string[];
    waterTemperatureSourceIds: string[];
    weatherPointIds: string[];
    notes: string;
  };
  /** Optional river/reach limitation appended to every Activity explanation. */
  scopeCopy?: string;
  /** Optional reach guidance shown only during pre-run, beginning, and building. */
  earlySeasonScopeCopy?: string;
  weights: {
    light: number;
    waterTemperature: number;
    /** Winter holding only: recent measured-water direction and stability. */
    temperatureTrend?: number;
    riverBehavior: number;
    weather: number;
  };
  /** Species/run-specific hydraulic change thresholds when Push is unavailable. */
  hydraulicTrend?: {
    rising24h: { absolute: number; percent: number };
    meaningfulRise24h: { absolute: number; percent: number };
    sharpRise24h: { absolute: number; percent: number };
  };
  temperature: {
    coldF: number;
    preferredMinF: number;
    preferredMaxF: number;
    warmF: number;
    barrierF: number;
  };
  /**
   * Optional, audited point adjustments for conditional response propensity by
   * lifecycle stage. These shape Activity without changing migration presence.
   */
  stageResponseAdjustment?: Partial<Record<RunStage, number>>;
  caps: {
    noMeasuredRiverData: number;
    noWaterTemperature: number;
    lateRun: number;
    ending: number;
    /** True upper bound for weather-only scoring; unlike data ceilings, it is not a multiplier. */
    weatherOnlyMaximum?: number;
    /** Optional stricter true upper bound for a next-day weather-only forecast. */
    weatherOnlyTomorrowMaximum?: number;
    /**
     * Optional proportional reduction when the weather-only inputs cannot
     * observe a species' primary response driver. Applied before true maxima.
     */
    weatherOnlyEvidenceScale?: number;
    /** Optional point deduction used instead of the proportional taper ceiling. */
    taperingPenalty?: number;
    /** True ceiling applied after an audited stage-response adjustment. */
    stageResponseMaximum?: number;
    /** Optional audited replacement for the default 39-point warm-water ceiling. */
    warmWaterMaximum?: number;
    /** Optional calendar ramp that removes stage-boundary score discontinuities. */
    lifecycleRamp?: {
      peakEnd: string;
      taperingEnd: string;
      endingEnd: string;
    };
  };
  evidenceNotes: string;
};

export type RunStageCopyStrategy =
  | "default"
  | "pere_marquette"
  | "betsie_homestead"
  | "big_manistee_tailwater"
  | "muskegon_croton_tailwater"
  | "st_joseph_corridor"
  | "onboarding_corridor";

export type DataQuality = {
  label: "Fresh" | "Partial" | "Stale" | "Limited";
  reasonCodes: RiverRunReasonCode[];
};

export type InterpretationNote = {
  headline: string;
  detail: string;
  reasonCodes: RiverRunReasonCode[];
};

export type FishabilityBands = {
  version: string;
  metric: RiverMetric;
  sourceLabel: string;
  tooLow: { max: number };
  lowFishable: { min: number; max: number };
  ideal: { min: number; max: number };
  highFishable: { min: number; max: number };
  blownOut: { min: number };
  caps: {
    staleGauge: number;
    unknownTrend: number;
    veryLow: number;
    blownOut: number;
    sharpRiseHigh: number;
  };
  evidenceNotes: string;
  sourceNotes: string;
};

export type BaselineCoverage = {
  metric: RiverMetric;
  version: string;
  hasPercentileBaselines: boolean;
  coveredWindowPercent: number;
  minimumHistoryYears: number;
  sourceNotes: string;
};

export type HydraulicSourceRole =
  | "primary"
  | "upstream_context"
  | "tributary_context"
  | "secondary_context";

export type HydraulicSourceConfig = {
  sourceId: string;
  provider: GaugeProvider;
  siteId: string;
  name: string;
  role: HydraulicSourceRole;
  primaryMetric: RiverMetric;
  availableMetrics: RiverMetric[];
  historyYearsAvailable: number;
  maxAgeHours: number;
  reachQuality: ReachQuality;
  reachNotes: string;
};

export type WaterTemperatureSourceRole =
  | "primary"
  | "fallback"
  | "validation";

export type WaterTemperatureSourceConfig = {
  sourceId: string;
  provider: TemperatureProvider;
  siteId: string;
  seriesId?: string;
  name: string;
  role: WaterTemperatureSourceRole;
  priority: number;
  sourceType: Exclude<TemperatureSourceType, "unavailable">;
  maxAgeHours: number;
  smoothingWindowHours: number;
  minValidF: number;
  maxValidF: number;
  maxRateChangeFPerHour: number;
  maxPeerDifferenceF: number;
  adjustmentF?: number;
  /** Fixed audited record used when the provider does not publish normals. */
  historicalStartYear?: number;
  /** Fixed audited record used when the provider does not publish normals. */
  historicalEndYear?: number;
  reachNotes: string;
  attribution: string;
};

/**
 * A reach-scoped optical turbidity observation. Turbidity is display-only:
 * it is never treated as visibility and never feeds a scored primitive.
 */
export type TurbiditySourceConfig = {
  sourceId: string;
  provider: "USGS";
  siteId: string;
  parameterCode: "63680";
  name: string;
  displayLabel: string;
  priority: number;
  maxAgeHours: number;
  reachQuality: ReachQuality;
  reachNotes: string;
  attribution: string;
};

export type FishCountObservationType =
  | "hatchery_return"
  | "ladder_passage"
  | "weir_passage"
  | "trap_recovery"
  | "separator_recovery";

export type RiverRunFishCountSpecies =
  | "chinook_salmon"
  | "coho_salmon"
  | "steelhead"
  | "lake_run_brown_trout";

export type FishCountSourceConfig = {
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
  /** Exact label used in the provider document when it differs from public copy. */
  reportFacilityName?: string;
  observationType: FishCountObservationType;
  eligibleSpecies: RiverRunFishCountSpecies[];
  sourceUrl: string;
  updateCadence: "daily" | "weekly" | "seasonal";
  maximumAgeHours: number;
  preliminary: boolean;
  operatingSeason: string;
  representedReach: string;
  limitation: string;
  recapturePolicy: string;
  attribution: string;
};

export type RiverRunFishCountRead = {
  status: "available" | "stale" | "unavailable";
  sourceId: string;
  provider: FishCountSourceConfig["provider"];
  facilityName: string;
  observationType: FishCountObservationType;
  species: RiverRunFishCountSpecies;
  period: "weekly" | "season_to_date";
  adultTotal: number | null;
  jackTotal: number | null;
  observedTotal: number | null;
  /** Optional origin split when the official source publishes it. Jacks remain included in these source totals unless the source says otherwise. */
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

/** One authoritative provider artifact parsed once for every eligible species. */
export type RiverRunFishCountReport = {
  sourceId: string;
  provider: FishCountSourceConfig["provider"];
  fetchedAt: string;
  reportIdentity: string;
  fetchStatus: "success" | "failed";
  failureReason?: "provider_failed" | "parser_changed";
  reads: Partial<Record<RiverRunFishCountSpecies, RiverRunFishCountRead>>;
  dataVersion: string;
};

export type HistoricalWaterTemperatureSourceConfig = {
  sourceId: string;
  provider: "USGS" | "WA_ECOLOGY";
  siteId: string;
  name: string;
  historicalStartYear: number;
  historicalEndYear: number;
  baselineVersion: string;
  /** Calendar-day radius used to pool archival observations; zero means exact date. */
  windowRadiusDays?: 0 | 3;
  reachNotes: string;
  attribution: string;
  normals: Record<string, {
    averageF: number;
    p10F: number;
    p25F: number;
    medianF: number;
    p75F: number;
    p90F: number;
    historicalYears: number;
    sampleCount: number;
    years: readonly number[];
  }>;
};

/**
 * Sparse, historical hydraulic observations exposed as archive context only.
 * This source never satisfies a live-hydraulics contract and never participates
 * in Activity, Push, Fishability, or any other scored primitive.
 */
export type HistoricalHydraulicSourceConfig = {
  sourceId: string;
  provider: "USGS";
  siteId: string;
  name: string;
  metric: "flow_cfs";
  historicalStartYear: number;
  historicalEndYear: number;
  baselineVersion: string;
  reachNotes: string;
  attribution: string;
  coverageNote: string;
  normal: {
    average: number;
    p10: number;
    p25: number;
    median: number;
    p75: number;
    p90: number;
    historicalYears: number;
    sampleCount: number;
    years: readonly number[];
  };
};

export type RiverLiveMetricId =
  | "flow_cfs"
  | "gage_height_ft"
  | "water_temp_f"
  | "turbidity_fnu";

export type RiverLiveMetricFreshness =
  | "fresh"
  | "delayed"
  | "older_than_24h"
  | "missing";

export type RiverLiveMetricTrendDirection =
  | "rising"
  | "falling"
  | "increasing"
  | "decreasing"
  | "warming"
  | "cooling"
  | "stable"
  | "unknown";

export type RiverLiveSeasonalContext = {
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

export type FixedFlowSeasonalNormal = {
  average: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  historicalYears: number;
  sampleCount: number;
  availableWindowDays: number;
  windowStartMonthDay: string;
  windowEndMonthDay: string;
};

export type FixedFlowSeasonalBaseline = {
  baselineVersion: string;
  historicalStartYear: number;
  historicalEndYear: number;
  attribution: string;
  normals: Readonly<Record<string, FixedFlowSeasonalNormal>>;
};

export type RiverLiveConditionMetric = {
  metric: RiverLiveMetricId;
  label: string;
  value: number | null;
  unit: "CFS" | "ft" | "°F" | "FNU";
  observedAt?: string;
  freshness: RiverLiveMetricFreshness;
  approvalStatus?: string;
  qualifier?: string;
  sourceId: string;
  provider: "USGS" | "MONITOR_MY_WATERSHED" | "NOAA_NDBC" | "WA_ECOLOGY";
  stationName: string;
  siteId: string;
  representedReach: string;
  attribution: string;
  trend24h: {
    direction: RiverLiveMetricTrendDirection;
    delta: number | null;
    percentDelta: number | null;
    comparisonObservedAt?: string;
  };
  seasonalContext?: RiverLiveSeasonalContext;
};

export type RiverLiveConditions = {
  riverId: string;
  status: "available" | "partial" | "unavailable";
  refreshedAt: string;
  localDate: string;
  refreshSlot: string;
  metrics: RiverLiveConditionMetric[];
  limitation: string;
  dataVersion: string;
};

export type WeatherPointConfig = {
  weatherPointId: string;
  lat: number;
  lon: number;
  role: "primary" | "basin_context";
  basinWeight?: number;
};

export type MigratoryRiverTargetSpecies = Extract<
  RiverRunSpecies,
  | "chinook_salmon"
  | "coho_salmon"
  | "steelhead"
  | "lake_run_brown_trout"
>;

export type RiverFoundationReach = {
  reachId: string;
  displayName: string;
  order: number;
  role:
    | "tailwater"
    | "terminal"
    | "downstream"
    | "upper"
    | "middle"
    | "lower"
    | "harbor"
    | "mouth_context";
  gaugeRepresented: boolean;
  notes: string;
  sourceNotes: string;
};

export type RiverFoundationLocation = {
  locationId: string;
  officialName: string;
  aliases?: string[];
  state: USStateCode;
  latitude: number;
  longitude: number;
  coordinateSource: string;
  coordinateStatus: "verified" | "provisional";
  riverMile?: number;
  reachId: string;
  kind: "access" | "landmark" | "dam" | "fish_ladder" | "gauge" | "barrier";
  fishPassage:
    | "passable"
    | "limited"
    | "impassable"
    | "not_applicable";
  publicUpstreamLimit?: boolean;
  publicAccess: "verified" | "restricted" | "not_public" | "unknown";
  fishingSuitability: {
    bank: "yes" | "limited" | "no" | "unknown";
    wading: "yes" | "limited" | "no" | "unknown";
    boat: "yes" | "limited" | "no" | "unknown";
  };
  beginnerSuitable: boolean;
  restrictionNotes: string;
  sourceNotes: string;
};

export type RiverFoundationStateRegulation = {
  state: USStateCode;
  version: string;
  jurisdiction: string;
  reminderCopy: string;
  accessAndSafetyNotes: string;
  sourceNotes: string;
};

export type RiverFoundationRegulation = {
  version: string;
  legalReach: string;
  waterType: "type_3";
  yearRoundTroutSalmon: boolean;
  rainbowTroutPossessionLimit: string;
  specialArtificialLureWindow: {
    start: string;
    end: string;
    description: string;
  };
  noUnverifiedDistanceClosureConfigured: true;
  accessAndSafetyNotes: string;
  sourceNotes: string;
};

export type RiverFoundationConfig = {
  version: string;
  corridorLengthMiles: number;
  upstreamTerminus: string;
  downstreamTerminus: string;
  targetSpecies: MigratoryRiverTargetSpecies[];
  reaches: RiverFoundationReach[];
  locations?: RiverFoundationLocation[];
  primaryGaugeReachId: string | null;
  contextualGaugeSiteIds: string[];
  weatherStrategy: {
    mode: "single_point";
    primaryWeatherPointId: string;
    basinRepresentation: string;
    sourceNotes: string;
  };
  regulation?: RiverFoundationRegulation;
  stateRegulations?: RiverFoundationStateRegulation[];
  evidenceNotes: string;
};

export type ConditionRefreshSchedule = {
  /**
   * Local observation slots used from stagingStart through the historical
   * presence tail so live Fishability remains current while opportunity is
   * still described.
   * The protected server job runs shortly after each configured slot so the
   * source's newest transmitted observation has time to arrive.
   */
  activeSlots: string[];
  /**
   * Lower-frequency local slots used outside the active seasonal window.
   */
  inactiveSlots: string[];
  evidenceNotes: string;
};

export type RiverProfile = {
  riverId: string;
  displayName: string;
  /**
   * Optional catalog/presentation placements for one canonical hydrologic
   * river. Scoring, baselines, and run identity remain attached to riverId;
   * these entries only select state-scoped access and regulation context.
   */
  presentationContexts?: Array<{
    state: USStateCode;
    displayName?: string;
    defaultReachId?: string;
    foundationReachIds?: string[];
    regulationReminderCopy: string;
  }>;
  state: USStateCode;
  region: RiverRunRegion;
  timezone: string;

  mouthLat: number;
  mouthLon: number;
  hydraulicSources: HydraulicSourceConfig[];
  waterTemperatureSources: WaterTemperatureSourceConfig[];
  /** Optional accepted, reach-specific sources for raw FNU display only. */
  turbiditySources?: TurbiditySourceConfig[];
  /** Optional official facility observations; never an input to scored primitives. */
  fishCountSources?: FishCountSourceConfig[];
  /** Optional historical-only context; never a current measured reading. */
  historicalWaterTemperatureSource?: HistoricalWaterTemperatureSourceConfig;
  /** Optional sparse historical flow context; never a current measured reading. */
  historicalHydraulicSource?: HistoricalHydraulicSourceConfig;
  /** Optional fixed-era flow context used when the modern gauge regime is the accepted comparison. */
  fixedFlowSeasonalBaseline?: FixedFlowSeasonalBaseline;
  weatherPoints: WeatherPointConfig[];
  foundation?: RiverFoundationConfig;
  conditionRefreshSchedule: ConditionRefreshSchedule;

  conditionDataCapabilities: {
    hydraulics: RiverConditionDataCapability;
    waterTemperature: RiverConditionDataCapability;
    turbidity?: RiverConditionDataCapability;
  };

  supportStatus: SupportStatus;
  gaugeLimitationCopy: string;
  regulationReminderCopy?: string;
};

export type HistoricalPresenceConfig = {
  maximum: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  distributionScope: "concentrated" | "sectional" | "broad";
  curveVersion: string;
  evidenceNotes: string;
  sourceNotes: string;
  anchors: Array<{
    dayOffsetFromStart: number;
    fractionOfMaximum: number;
  }>;
};

export type SeasonalZonePhasePlan = {
  beginning: string[];
  buildingEarly: string[];
  buildingEstablished: string[];
  buildingBroad: string[];
  peak: string[];
  tapering: string[];
  ending: string[];
};

export type SeasonalZonePlan = {
  version: string;
  /**
   * Nearby receiving-water, harbor, estuary, or mouth direction shown during
   * Before Migration and Beginning. It is never an access record.
   */
  earlyApproach?: {
    label: string;
    sourceNotes: string;
  };
  /**
   * Winter-only access orientation. Every phase reach remains viable; these
   * reaches identify the best place to start because the Activity inputs and
   * accepted holding-water evidence are strongest there.
   */
  winterHoldingGuidance?: {
    preferredStartReachIds: string[];
    activityScopeCopy: string;
    sourceNotes: string;
  };
  phases: SeasonalZonePhasePlan;
  evidenceNotes: string;
};

export type SpeciesBiologyProfile = {
  biologyProfileId: string;
  species: RiverRunSpecies;
  commonName: string;
  scientificName: string;
  region: RiverRunRegion;
  movementEngineId: MovementEngineId;
  migrationPurpose:
    | "spawning"
    | "pre_spawn_overwintering"
    | "post_spawn_winter_feeding";
  semelparous: boolean;
  adultMigrationTemperature: {
    coldHoldingF?: number;
    supportiveMinF: number;
    preferredMinF?: number;
    supportiveMaxF: number;
    tooWarmF: number;
    migrationBarrierF: number;
  };
  environmentalResponse: {
    risingFlow:
      | "supportive_within_fishable_bounds"
      | "not_used_by_current_public_primitives";
    precipitation: "precursor_only";
    strongSignalRequiresMeasuredGaugeResponse: true;
    peakFloodIsAutomaticallyPositive: false;
  };
  evidenceNotes: string;
  sourceNotes: string;
};

export type PushRules = {
  version: string;
  /** Monitor the ending phase when the fall report hands off directly to winter holding. */
  monitorThroughRunEnd?: boolean;
  /** Legacy runs retain the weighted rain/flow/temperature model by default. */
  model?: "legacy_weighted" | "direct_event_state";
  /**
   * Positive-only direct-observation policy. A source may be omitted, but
   * modeled precipitation is never substituted for either direct signal.
   */
  directEvent?: {
    hydraulic: "trigger" | "disabled";
    temperature: "trigger_and_constraint" | "constraint_only" | "disabled";
    /** Evidence grade for how directly the scored source represents the product corridor. */
    evidenceConfidence?: "standard" | "lower";
    /** Optional ceiling for proxy sources; level 2 corresponds to Elevated. */
    maximumLevel?: 1 | 2 | 3;
    /** Required public limitation when a lower-confidence proxy is used. */
    limitationCopy?: string;
    /** Smallest biologically meaningful cooling event; smaller changes stay neutral. */
    buildingCoolingF: number;
    coolingF: number;
    strongCoolingF: number;
    persistenceHours: 48;
    /** Fraction of the peak change that must remain for full/downgraded retention. */
    fullRetentionFraction: number;
    minimumRetentionFraction: number;
  };
  hydraulic: {
    metric: RiverMetric;
    sourceLabel: string;
    lowValue: number;
    highValue: number;
    severeHighValue: number;
    rising24h: {
      absolute: number;
      percent: number;
    };
    meaningfulRise24h: {
      absolute: number;
      percent: number;
    };
    sharpRise24h: {
      absolute: number;
      percent: number;
    };
  };
  rain: {
    meaningful48hIn: number;
    strong48hIn: number;
    heavy48hIn: number;
  };
  temperature: {
    suitabilityLabel: string;
    coldHoldingF?: number;
    supportiveMinF: number;
    preferredMinF?: number;
    supportiveMaxF: number;
    tooWarmF: number;
    migrationBarrierF: number;
  };
  caps: {
    staleGauge: number;
    unknownTrend: number;
    noGaugeResponse: number;
    tooWarm: number;
    migrationBarrier: number;
    severeHighFlow: number;
    outsideExtendedWindow: number;
    coldHolding?: number;
  };
  evidenceNotes: string;
  sourceNotes: string;
};

export type RiverRunProfile = {
  runId: string;
  riverId: string;
  biologyProfileId: string;

  displayName: string;
  species: RiverRunSpecies;
  season: Season;
  runType: RunType;
  movementEngineId: MovementEngineId;

  primitiveCapabilities: RiverRunPrimitiveCapabilities;
  runStageCopyStrategy?: RunStageCopyStrategy;
  /** Optional species endpoint override; defaults to the river's migratory reaches. */
  seasonalZoneReachIds?: string[];
  /** Audited river/run-specific phase geography used by Spot Finder. */
  seasonalZonePlan?: SeasonalZonePlan;

  runWindow: {
    preRunStart: string;
    stagingStart: string;
    start: string;
    beginningEnd: string;
    buildingEstablishedStart: string;
    /** Optional later-building boundary for species that broaden substantially before peak. */
    buildingBroadStart?: string;
    peakStart: string;
    peak: string;
    peakEnd: string;
    taperingEnd: string;
    end: string;
    lateEnd: string;
    postRunLateCopyEnd: string;
  };

  /**
   * Optional handoff into a separately scored seasonal experience. The
   * current migration primitives stop at `runWindow.end`; they do not pretend
   * to score the destination season with the wrong model.
   */
  handoff?: {
    type: "winter_holding";
    start: string;
    destinationRunType: "holding";
    retainedPresenceFraction: number;
  };

  historicalPresence: HistoricalPresenceConfig;

  activity?: ActivityRules;

  push?: PushRules;

  fishabilityBands?: FishabilityBands;
  baselineCoverage?: BaselineCoverage;

  waterTemperature?: {
    sourcePriority: string[];
    upstreamFallbackPositiveSignalCap: 0 | 1;
    notes: string;
  };

  conditionsSuggest?: {
    baselineVersion: string;
    temperatureSourceId: string;
    finalCheckpointDaysAfterPeak: number;
    minimumUsableYears: number;
    minimumCoveragePercent: number;
    aheadPercentile: number;
    delayedPercentile: number;
    coolEnoughPercentileCap: number;
    gaugeWeight?: number;
    waterTemperatureWeight?: number;
  };

  userCopyHints?: {
    stagingTip?: string;
    preRunTip?: string;
    peakTip?: string;
    endingTip?: string;
  };

  researchNotes?: string;
  sourceNotes?: string;
};

export type PublicAuditGate = {
  isEnabled: boolean;
  auditVersion?: string;
  notes?: string;
};

export type AuditedRiverRunProfile = RiverRunProfile & {
  publicAudit: PublicAuditGate;
};

export type ObservedConditionRunProfile = RiverRunProfile & {
  primitiveCapabilities: {
    migrationStage: { status: "available" };
    activity: { status: "available" };
    fishInRiver: { status: "available" };
    fishability: { status: "available" };
    migrationTiming: { status: "available" };
    push: { status: "available" };
  };
  push: PushRules;
  fishabilityBands: FishabilityBands;
  baselineCoverage: BaselineCoverage;
  waterTemperature: NonNullable<RiverRunProfile["waterTemperature"]>;
  conditionsSuggest: NonNullable<RiverRunProfile["conditionsSuggest"]>;
};

export type AuditedObservedRiverRunProfile = ObservedConditionRunProfile & {
  publicAudit: PublicAuditGate;
};

export type RiverRunConfigurationStatus =
  | "draft"
  | "published"
  | "archived";

export type RiverRunConfigurationDocument = {
  schemaVersion: "river-run-config-v1";
  configVersion: string;
  movementEngineVersion: string;
  river: RiverProfile;
  biologyProfiles: SpeciesBiologyProfile[];
  runs: AuditedRiverRunProfile[];
};

export type RiverRunConfigurationRevision = {
  configKey: string;
  revision: number;
  status: RiverRunConfigurationStatus;
  document: RiverRunConfigurationDocument;
  evidenceNotes: string;
  publishedAt?: string;
};

export type RiverRunValidationCode =
  | RiverRunReasonCode
  | "config_required_field_missing"
  | "config_invalid_value"
  | "config_date_invalid"
  | "config_date_order_invalid"
  | "config_source_invalid"
  | "config_source_reference_missing"
  | "config_movement_engine_unavailable"
  | "config_revision_invalid"
  | "audit_field_missing"
  | "audit_gate_disabled"
  | "audit_notes_missing"
  | "temperature_source_invalid";

export type RiverRunValidationSeverity = "error" | "warning";

export type RiverRunValidationIssue = {
  code: RiverRunValidationCode;
  severity: RiverRunValidationSeverity;
  field: string;
  message: string;
};

export type RiverValidationResult = {
  kind: "river";
  riverId?: string;
  valid: boolean;
  publicVisible: boolean;
  issues: RiverRunValidationIssue[];
};

export type RunValidationResult = {
  kind: "run";
  riverId?: string;
  runId?: string;
  valid: boolean;
  publicVisible: boolean;
  issues: RiverRunValidationIssue[];
};

export type RiverRunCatalogEntry = {
  runId: string;
  displayName: string;
  species: RiverRunSpecies;
  season: Season;
  supportStatus: SupportStatus;
};

export type VisibleRiverRunCatalog = {
  state: USStateCode;
  rivers: Array<{
    riverId: string;
    displayName: string;
    runs: RiverRunCatalogEntry[];
  }>;
};
