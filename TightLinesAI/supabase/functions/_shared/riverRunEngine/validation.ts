import { getMovementEngineDefinition } from "./config/movementEngines.ts";
import { isValidRefreshSlot } from "./snapshot/refreshSlots.ts";
import type {
  ActivityRules,
  MovementEngineId,
  RiverMetric,
  RiverProfile,
  RiverRunConfigurationRevision,
  RiverRunProfile,
  RiverRunSpecies,
  RiverRunValidationIssue,
  RiverValidationResult,
  RunType,
  RunValidationResult,
  Season,
  SpeciesBiologyProfile,
  SupportStatus,
  USStateCode,
  VisibleRiverRunCatalog,
} from "./types.ts";

const STATES: readonly USStateCode[] = [
  "AL",
  "AK",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "HI",
  "ID",
  "IL",
  "IN",
  "IA",
  "KS",
  "KY",
  "LA",
  "ME",
  "MD",
  "MA",
  "MI",
  "MN",
  "MS",
  "MO",
  "MT",
  "NE",
  "NV",
  "NH",
  "NJ",
  "NM",
  "NY",
  "NC",
  "ND",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VT",
  "VA",
  "WA",
  "WV",
  "WI",
  "WY",
  "DC",
];
const SEASONS: readonly Season[] = ["spring", "summer", "fall", "winter"];
const SPECIES: readonly RiverRunSpecies[] = [
  "chinook_salmon",
  "coho_salmon",
  "steelhead",
  "skamania",
  "lake_run_brown_trout",
  "atlantic_salmon",
];
const RUN_TYPES: readonly RunType[] = [
  "fall_spawn",
  "fall_repeat_spawn",
  "fall_entry",
  "winter_run",
  "spring_spawn",
  "summer_run",
  "holding",
];
const MOVEMENT_ENGINES: readonly MovementEngineId[] = [
  "fall_cooling",
  "fall_repeat_spawner_cooling",
  "fall_entry_cooling",
  "spring_warming",
  "winter_entry",
  "winter_thaw",
  "summer_cooling",
  "stable_cool_holding",
];
const METRICS: readonly RiverMetric[] = ["flow_cfs", "gage_height_ft"];
const SUPPORT_STATUSES: readonly SupportStatus[] = ["beta", "verified"];

function issue(
  field: string,
  message: string,
  code: RiverRunValidationIssue["code"] = "config_required_field_missing",
  severity: RiverRunValidationIssue["severity"] = "error",
): RiverRunValidationIssue {
  return { code, severity, field, message };
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidRegion(value: unknown): value is string {
  return hasText(value) && /^[a-z][a-z0-9_]*$/.test(value);
}

function validCap(value: unknown, maximum: number): value is number {
  return hasNumber(value) && value >= 0 && value <= maximum;
}

function includes<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function isValidTimezone(timezone: unknown): timezone is string {
  if (!hasText(timezone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(
      new Date(0),
    );
    return true;
  } catch {
    return false;
  }
}

function isValidLat(lat: unknown): lat is number {
  return hasNumber(lat) && lat >= -90 && lat <= 90;
}

function isValidLon(lon: unknown): lon is number {
  return hasNumber(lon) && lon >= -180 && lon <= 180;
}

function parseMonthDay(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const daysInMonth =
    [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (day < 1 || day > daysInMonth) return null;
  return [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335][month - 1] +
    day;
}

function forwardDistance(from: number, to: number): number {
  return to >= from ? to - from : 366 - from + to;
}

export function validateRiverProfile(
  river: RiverProfile,
): RiverValidationResult {
  const issues: RiverRunValidationIssue[] = [];
  if (!hasText(river.riverId)) {
    issues.push(issue("riverId", "River ID is required."));
  }
  if (!hasText(river.displayName)) {
    issues.push(issue("displayName", "River display name is required."));
  }
  if (river.presentationContexts != null) {
    const presentationStates = new Set<USStateCode>();
    if (river.presentationContexts.length === 0) {
      issues.push(issue(
        "presentationContexts",
        "River presentation contexts cannot be empty when configured.",
        "config_invalid_value",
      ));
    }
    river.presentationContexts.forEach((context, index) => {
      const field = `presentationContexts[${index}]`;
      if (
        !includes(STATES, context.state) ||
        presentationStates.has(context.state)
      ) {
        issues.push(issue(
          `${field}.state`,
          "Presentation states must be supported and unique.",
          "config_invalid_value",
        ));
      }
      presentationStates.add(context.state);
      if (!hasText(context.regulationReminderCopy)) {
        issues.push(issue(
          `${field}.regulationReminderCopy`,
          "Every state presentation requires regulation reminder copy.",
          "audit_notes_missing",
        ));
      }
      if (context.foundationReachIds) {
        const foundationReachIds = new Set(
          river.foundation?.reaches.map((reach) => reach.reachId) ?? [],
        );
        if (
          context.foundationReachIds.length === 0 ||
          new Set(context.foundationReachIds).size !==
            context.foundationReachIds.length ||
          context.foundationReachIds.some((reachId) =>
            !foundationReachIds.has(reachId)
          )
        ) {
          issues.push(issue(
            `${field}.foundationReachIds`,
            "Presentation reach IDs must be unique references to the river foundation.",
            "config_source_reference_missing",
          ));
        }
      }
    });
  }
  if (!includes(STATES, river.state)) {
    issues.push(
      issue("state", "River state is not supported.", "config_invalid_value"),
    );
  }
  if (!isValidRegion(river.region)) {
    issues.push(
      issue(
        "region",
        "River region must be a stable lowercase snake_case evidence region.",
        "config_invalid_value",
      ),
    );
  }
  if (!isValidTimezone(river.timezone)) {
    issues.push(
      issue(
        "timezone",
        "River timezone must be valid.",
        "config_invalid_value",
      ),
    );
  }
  if (!isValidLat(river.mouthLat)) {
    issues.push(
      issue(
        "mouthLat",
        "River mouth latitude must be valid.",
        "config_invalid_value",
      ),
    );
  }
  if (!isValidLon(river.mouthLon)) {
    issues.push(
      issue(
        "mouthLon",
        "River mouth longitude must be valid.",
        "config_invalid_value",
      ),
    );
  }
  if (!includes(SUPPORT_STATUSES, river.supportStatus)) {
    issues.push(
      issue(
        "supportStatus",
        "River support status is invalid.",
        "config_invalid_value",
      ),
    );
  }
  if (!hasText(river.gaugeLimitationCopy)) {
    issues.push(
      issue("gaugeLimitationCopy", "Gauge limitation copy is required."),
    );
  }
  if (
    river.regulationReminderCopy != null &&
    !hasText(river.regulationReminderCopy)
  ) {
    issues.push(
      issue(
        "regulationReminderCopy",
        "River-specific regulation copy cannot be empty.",
        "config_invalid_value",
      ),
    );
  }

  const conditionCapabilities = river.conditionDataCapabilities;
  for (const field of ["hydraulics", "waterTemperature"] as const) {
    const capability = conditionCapabilities?.[field];
    if (
      !capability || !["available", "unavailable"].includes(capability.status)
    ) {
      issues.push(
        issue(
          `conditionDataCapabilities.${field}`,
          "River condition-data capability must be explicit.",
          "config_invalid_value",
        ),
      );
    } else if (
      capability.status === "unavailable" && !hasText(capability.notes)
    ) {
      issues.push(
        issue(
          `conditionDataCapabilities.${field}.notes`,
          "Unavailable river data requires an evidence note.",
          "audit_notes_missing",
        ),
      );
    }
  }

  validateHydraulicSources(river, issues);
  validateTemperatureSources(river, issues);
  validateTurbiditySources(river, issues);
  validateFishCountSources(river, issues);
  validateWeatherPoints(river, issues);
  validateRiverFoundation(river, issues);
  validateConditionRefreshSchedule(river, issues);

  const valid = issues.every((item) => item.severity !== "error");
  return {
    kind: "river",
    riverId: river.riverId,
    valid,
    publicVisible: valid,
    issues,
  };
}

function validateFishCountSources(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  if (river.fishCountSources == null) return;
  const sourceIds = new Set<string>();
  river.fishCountSources.forEach((source, index) => {
    const field = `fishCountSources[${index}]`;
    const allowedSpecies = [
      "chinook_salmon",
      "coho_salmon",
      "steelhead",
      "lake_run_brown_trout",
    ];
    if (
      !hasText(source.sourceId) || sourceIds.has(source.sourceId) ||
      ![
        "WDFW_ESCAPEMENT",
        "TACOMA_POWER",
        "INDIANA_DNR_TABLEAU",
        "WISCONSIN_DNR_ROOT",
        "WISCONSIN_DNR_BESADNY",
        "WISCONSIN_DNR_BRULE",
        "ODFW_WINCHESTER",
      ].includes(source.provider) ||
      !hasText(source.facilityName) ||
      ![
        "hatchery_return",
        "ladder_passage",
        "weir_passage",
        "trap_recovery",
        "separator_recovery",
      ].includes(source.observationType) ||
      !Array.isArray(source.eligibleSpecies) ||
      source.eligibleSpecies.length === 0 ||
      new Set(source.eligibleSpecies).size !== source.eligibleSpecies.length ||
      source.eligibleSpecies.some((species) =>
        !allowedSpecies.includes(species)
      ) ||
      !/^https:\/\//.test(source.sourceUrl) ||
      !["daily", "weekly", "seasonal"].includes(source.updateCadence) ||
      !hasNumber(source.maximumAgeHours) || source.maximumAgeHours <= 0 ||
      !hasText(source.operatingSeason) || !hasText(source.representedReach) ||
      !hasText(source.limitation) || !hasText(source.recapturePolicy) ||
      !hasText(source.attribution)
    ) {
      issues.push(issue(
        field,
        "Fish-count sources require unique IDs, an official provider/URL, explicit facility semantics, species, cadence/freshness, and limitation/recapture notes.",
        "config_source_invalid",
      ));
    }
    sourceIds.add(source.sourceId);
  });
}

function validateRiverFoundation(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  const foundation = river.foundation;
  if (foundation == null) return;

  if (!hasText(foundation.version)) {
    issues.push(
      issue("foundation.version", "River foundation version is required."),
    );
  }
  if (
    !hasNumber(foundation.corridorLengthMiles) ||
    foundation.corridorLengthMiles <= 0
  ) {
    issues.push(issue(
      "foundation.corridorLengthMiles",
      "River foundation corridor length must be positive.",
      "config_invalid_value",
    ));
  }
  if (!hasText(foundation.upstreamTerminus)) {
    issues.push(
      issue(
        "foundation.upstreamTerminus",
        "River foundation upstream terminus is required.",
      ),
    );
  }
  if (!hasText(foundation.downstreamTerminus)) {
    issues.push(
      issue(
        "foundation.downstreamTerminus",
        "River foundation downstream terminus is required.",
      ),
    );
  }
  const targetSpecies = foundation.targetSpecies;
  const allowedSpecies = [
    "chinook_salmon",
    "coho_salmon",
    "steelhead",
    "lake_run_brown_trout",
  ] as const;
  if (
    !Array.isArray(targetSpecies) ||
    targetSpecies.length === 0 ||
    new Set(targetSpecies).size !== targetSpecies.length ||
    targetSpecies.some((species) => !allowedSpecies.includes(species))
  ) {
    issues.push(issue(
      "foundation.targetSpecies",
      "River foundation target species must be unique and limited to the approved migratory scope.",
      "config_invalid_value",
    ));
  }

  const reaches = foundation.reaches;
  const reachIds = new Set<string>();
  if (!Array.isArray(reaches) || reaches.length === 0) {
    issues.push(issue(
      "foundation.reaches",
      "River foundation requires at least one researched reach.",
      "config_invalid_value",
    ));
  } else {
    const represented = [] as string[];
    reaches.forEach((reach, index) => {
      const field = `foundation.reaches[${index}]`;
      if (!hasText(reach.reachId) || reachIds.has(reach.reachId)) {
        issues.push(
          issue(
            `${field}.reachId`,
            "Foundation reach IDs must be present and unique.",
            "config_invalid_value",
          ),
        );
      }
      reachIds.add(reach.reachId);
      if (
        !hasText(reach.displayName) || !hasText(reach.notes) ||
        !hasText(reach.sourceNotes)
      ) {
        issues.push(
          issue(
            field,
            "Foundation reaches require display, research, and source notes.",
            "audit_notes_missing",
          ),
        );
      }
      if (!Number.isInteger(reach.order) || reach.order < 1) {
        issues.push(
          issue(
            `${field}.order`,
            "Foundation reach order must be a positive integer.",
            "config_invalid_value",
          ),
        );
      }
      if (reach.gaugeRepresented) represented.push(reach.reachId);
    });
    const primaryGaugeInvalid = foundation.primaryGaugeReachId == null
      ? represented.length !== 0
      : represented.length !== 1 ||
        represented[0] !== foundation.primaryGaugeReachId;
    if (primaryGaugeInvalid) {
      issues.push(issue(
        "foundation.primaryGaugeReachId",
        foundation.primaryGaugeReachId == null
          ? "A river without a primary gauge cannot mark a foundation reach as gauge-represented."
          : "Exactly one foundation reach must be represented by the primary gauge.",
        "config_source_invalid",
      ));
    }
  }

  if (foundation.locations != null) {
    const locationIds = new Set<string>();
    let upstreamLimitBarrierCount = 0;
    foundation.locations.forEach((location, index) => {
      const field = `foundation.locations[${index}]`;
      if (
        !hasText(location.locationId) || locationIds.has(location.locationId)
      ) {
        issues.push(issue(
          `${field}.locationId`,
          "Foundation location IDs must be present and unique.",
          "config_invalid_value",
        ));
      }
      locationIds.add(location.locationId);
      if (
        !hasText(location.officialName) ||
        !hasText(location.coordinateSource) ||
        !hasText(location.restrictionNotes) ||
        !hasText(location.sourceNotes)
      ) {
        issues.push(issue(
          field,
          "Foundation locations require official names, coordinate sources, restrictions, and source notes.",
          "audit_notes_missing",
        ));
      }
      if (
        !includes(STATES, location.state) ||
        !isValidLat(location.latitude) ||
        !isValidLon(location.longitude) ||
        !["verified", "provisional"].includes(location.coordinateStatus) ||
        !reachIds.has(location.reachId)
      ) {
        issues.push(issue(
          field,
          "Foundation locations require a supported state, valid coordinates, and an existing reach.",
          "config_invalid_value",
        ));
      }
      if (
        location.kind === "barrier" &&
        (location.fishPassage === "impassable" ||
          location.publicUpstreamLimit === true)
      ) {
        upstreamLimitBarrierCount++;
      }
      if (
        (location.publicAccess !== "verified" ||
          location.coordinateStatus !== "verified") &&
        location.beginnerSuitable
      ) {
        issues.push(issue(
          `${field}.beginnerSuitable`,
          "Only verified public access may be beginner-facing.",
          "config_invalid_value",
        ));
      }
    });
    if (upstreamLimitBarrierCount !== 1) {
      issues.push(issue(
        "foundation.locations",
        "A supported migratory corridor requires exactly one configured upstream-limit barrier.",
        "config_invalid_value",
      ));
    }
  }

  if (
    !Array.isArray(foundation.contextualGaugeSiteIds) ||
    new Set(foundation.contextualGaugeSiteIds).size !==
      foundation.contextualGaugeSiteIds.length
  ) {
    issues.push(issue(
      "foundation.contextualGaugeSiteIds",
      "Contextual gauge site IDs must be an array of unique IDs; an audited river may have no accepted contextual gauge.",
      "config_source_invalid",
    ));
  }

  const weatherStrategy = foundation.weatherStrategy;
  const weatherPoint = river.weatherPoints.find((point) =>
    point.weatherPointId === weatherStrategy?.primaryWeatherPointId
  );
  if (
    weatherStrategy?.mode !== "single_point" ||
    !weatherPoint ||
    weatherPoint.role !== "primary" ||
    !hasText(weatherStrategy.basinRepresentation) ||
    !hasText(weatherStrategy.sourceNotes)
  ) {
    issues.push(issue(
      "foundation.weatherStrategy",
      "Foundation weather strategy must identify the configured primary point and evidence notes.",
      "config_source_invalid",
    ));
  }

  const regulation = foundation.regulation;
  if (
    regulation && (
      !hasText(regulation.version) ||
      !hasText(regulation.legalReach) ||
      regulation.waterType !== "type_3" ||
      regulation.yearRoundTroutSalmon !== true ||
      !hasText(regulation.rainbowTroutPossessionLimit) ||
      !hasText(regulation.specialArtificialLureWindow?.start) ||
      !hasText(regulation.specialArtificialLureWindow?.end) ||
      !hasText(regulation.specialArtificialLureWindow?.description) ||
      regulation.noUnverifiedDistanceClosureConfigured !== true ||
      !hasText(regulation.accessAndSafetyNotes) ||
      !hasText(regulation.sourceNotes)
    )
  ) {
    issues.push(issue(
      "foundation.regulation",
      "Foundation regulation settings require current legal boundaries, rules, and source notes.",
      "config_source_invalid",
    ));
  }
  const stateRegulations = foundation.stateRegulations;
  if (stateRegulations != null) {
    const regulationStates = new Set<USStateCode>();
    stateRegulations.forEach((stateRegulation, index) => {
      const field = `foundation.stateRegulations[${index}]`;
      if (
        !includes(STATES, stateRegulation.state) ||
        regulationStates.has(stateRegulation.state) ||
        !hasText(stateRegulation.version) ||
        !hasText(stateRegulation.jurisdiction) ||
        !hasText(stateRegulation.reminderCopy) ||
        !hasText(stateRegulation.accessAndSafetyNotes) ||
        !hasText(stateRegulation.sourceNotes)
      ) {
        issues.push(issue(
          field,
          "State regulations require a unique state, jurisdiction, safety copy, and official source notes.",
          "config_source_invalid",
        ));
      }
      regulationStates.add(stateRegulation.state);
    });
  }
  if (!regulation && (!stateRegulations || stateRegulations.length === 0)) {
    issues.push(issue(
      "foundation.regulation",
      "Foundation regulation settings require either one legacy block or state-scoped regulation blocks.",
      "config_source_invalid",
    ));
  }
  if (!hasText(foundation.evidenceNotes)) {
    issues.push(
      issue(
        "foundation.evidenceNotes",
        "River foundation evidence notes are required.",
        "audit_notes_missing",
      ),
    );
  }
}

function validateConditionRefreshSchedule(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  const schedule = river.conditionRefreshSchedule;
  if (!schedule || typeof schedule !== "object") {
    issues.push(
      issue(
        "conditionRefreshSchedule",
        "A researched condition refresh schedule is required.",
        "config_invalid_value",
      ),
    );
    return;
  }
  for (
    const field of ["activeSlots", "inactiveSlots"] as const
  ) {
    const slots = schedule[field];
    if (!Array.isArray(slots) || slots.length === 0) {
      issues.push(
        issue(
          `conditionRefreshSchedule.${field}`,
          "Condition refresh schedules require at least one local slot.",
          "config_invalid_value",
        ),
      );
      continue;
    }
    if (
      slots.some((slot) => !isValidRefreshSlot(slot)) ||
      new Set(slots).size !== slots.length
    ) {
      issues.push(
        issue(
          `conditionRefreshSchedule.${field}`,
          "Condition refresh slots must be unique valid local HH:MM values.",
          "config_invalid_value",
        ),
      );
    }
    if (slots[0] !== "00:00") {
      issues.push(
        issue(
          `conditionRefreshSchedule.${field}`,
          "Condition refresh schedules must begin at 00:00 local time.",
          "config_invalid_value",
        ),
      );
    }
    const sorted = [...slots].sort();
    if (slots.some((slot, index) => slot !== sorted[index])) {
      issues.push(
        issue(
          `conditionRefreshSchedule.${field}`,
          "Condition refresh slots must be ordered from earliest to latest.",
          "config_invalid_value",
        ),
      );
    }
  }
  if (!hasText(schedule.evidenceNotes)) {
    issues.push(
      issue(
        "conditionRefreshSchedule.evidenceNotes",
        "Condition refresh cadence requires source evidence notes.",
        "config_required_field_missing",
      ),
    );
  }
}

function validateHydraulicSources(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  const historical = river.historicalHydraulicSource;
  if (historical) {
    const normal = historical.normal;
    if (
      historical.provider !== "USGS" ||
      historical.metric !== "flow_cfs" ||
      !hasText(historical.sourceId) || !hasText(historical.siteId) ||
      !hasText(historical.name) || !hasText(historical.baselineVersion) ||
      !hasText(historical.reachNotes) || !hasText(historical.attribution) ||
      !hasText(historical.coverageNote) ||
      !Number.isInteger(historical.historicalStartYear) ||
      !Number.isInteger(historical.historicalEndYear) ||
      historical.historicalEndYear < historical.historicalStartYear ||
      !normal || !hasNumber(normal.average) || !hasNumber(normal.p10) ||
      !hasNumber(normal.p25) || !hasNumber(normal.median) ||
      !hasNumber(normal.p75) || !hasNumber(normal.p90) ||
      !Number.isInteger(normal.historicalYears) ||
      normal.historicalYears < 2 || !Number.isInteger(normal.sampleCount) ||
      normal.sampleCount < normal.historicalYears ||
      !Array.isArray(normal.years) ||
      normal.years.length !== normal.historicalYears ||
      !(
        normal.p10 <= normal.p25 && normal.p25 <= normal.median &&
        normal.median <= normal.p75 && normal.p75 <= normal.p90
      )
    ) {
      issues.push(
        issue(
          "historicalHydraulicSource",
          "Historical-only hydraulics require an audited USGS identity, fixed years, provenance, ordered statistics, and at least two qualifying years.",
          "config_source_invalid",
        ),
      );
    }
  }
  const capability = river.conditionDataCapabilities?.hydraulics;
  if (capability?.status === "unavailable") {
    if (
      !Array.isArray(river.hydraulicSources) ||
      river.hydraulicSources.length > 0
    ) {
      issues.push(
        issue(
          "hydraulicSources",
          "A river marked without accepted hydraulics must not carry placeholder hydraulic sources.",
          "config_source_invalid",
        ),
      );
    }
    return;
  }
  if (
    !Array.isArray(river.hydraulicSources) ||
    river.hydraulicSources.length === 0
  ) {
    issues.push(
      issue(
        "hydraulicSources",
        "At least one hydraulic source is required.",
        "config_source_invalid",
      ),
    );
    return;
  }
  if (
    river.hydraulicSources.filter((source) => source.role === "primary")
      .length !== 1
  ) {
    issues.push(
      issue(
        "hydraulicSources",
        "Exactly one hydraulic source must be primary.",
        "config_source_invalid",
      ),
    );
  }
  const ids = new Set<string>();
  river.hydraulicSources.forEach((source, index) => {
    const field = `hydraulicSources[${index}]`;
    if (!hasText(source.sourceId) || ids.has(source.sourceId)) {
      issues.push(
        issue(
          `${field}.sourceId`,
          "Hydraulic source IDs must be present and unique.",
          "config_source_invalid",
        ),
      );
    }
    ids.add(source.sourceId);
    if (
      source.provider !== "USGS" || !hasText(source.siteId) ||
      !hasText(source.name)
    ) {
      issues.push(
        issue(
          field,
          "Hydraulic sources require a supported provider, site ID, and name.",
          "config_source_invalid",
        ),
      );
    }
    if (
      !includes(METRICS, source.primaryMetric) ||
      !Array.isArray(source.availableMetrics) ||
      !source.availableMetrics.includes(source.primaryMetric)
    ) {
      issues.push(
        issue(
          `${field}.primaryMetric`,
          "The primary hydraulic metric must be supported and available.",
          "gauge_metric_missing",
        ),
      );
    }
    if (!["good", "acceptable"].includes(source.reachQuality)) {
      issues.push(
        issue(
          `${field}.reachQuality`,
          "A public primary/context gauge needs an audited usable reach.",
          "gauge_reach_limited",
        ),
      );
    }
    if (!hasText(source.reachNotes)) {
      issues.push(
        issue(
          `${field}.reachNotes`,
          "Hydraulic reach notes are required.",
          "config_source_invalid",
        ),
      );
    }
    if (
      !hasNumber(source.historyYearsAvailable) ||
      source.historyYearsAvailable < 2
    ) {
      issues.push(
        issue(
          `${field}.historyYearsAvailable`,
          "Hydraulic sources need at least two usable history years.",
          "baseline_insufficient_history",
        ),
      );
    }
    if (!hasNumber(source.maxAgeHours) || source.maxAgeHours <= 0) {
      issues.push(
        issue(
          `${field}.maxAgeHours`,
          "Hydraulic max age must be positive.",
          "config_source_invalid",
        ),
      );
    }
  });
}

function validateTemperatureSources(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  const capability = river.conditionDataCapabilities?.waterTemperature;
  const historical = river.historicalWaterTemperatureSource;
  if (historical) {
    if (
      (historical.provider !== "USGS" &&
        historical.provider !== "WA_ECOLOGY") ||
      !hasText(historical.sourceId) ||
      !hasText(historical.siteId) || !hasText(historical.name) ||
      !hasText(historical.baselineVersion) || !hasText(historical.reachNotes) ||
      !hasText(historical.attribution) ||
      !Number.isInteger(historical.historicalStartYear) ||
      !Number.isInteger(historical.historicalEndYear) ||
      historical.historicalEndYear < historical.historicalStartYear ||
      (historical.windowRadiusDays != null &&
        historical.windowRadiusDays !== 0 &&
        historical.windowRadiusDays !== 3) ||
      !historical.normals || Object.keys(historical.normals).length === 0
    ) {
      issues.push(
        issue(
          "historicalWaterTemperatureSource",
          "Historical-only water temperature requires an audited agency identity, fixed years, provenance, baseline version, an allowed calendar window, and calendar-date normals.",
          "temperature_source_invalid",
        ),
      );
    }
    for (const [monthDay, normal] of Object.entries(historical.normals ?? {})) {
      if (
        !/^\d{2}-\d{2}$/.test(monthDay) ||
        !hasNumber(normal.averageF) || !hasNumber(normal.p10F) ||
        !hasNumber(normal.p25F) || !hasNumber(normal.medianF) ||
        !hasNumber(normal.p75F) || !hasNumber(normal.p90F) ||
        !Number.isInteger(normal.historicalYears) ||
        normal.historicalYears < 2 || !Number.isInteger(normal.sampleCount) ||
        normal.sampleCount < 1 || !Array.isArray(normal.years) ||
        normal.years.length !== normal.historicalYears
      ) {
        issues.push(
          issue(
            `historicalWaterTemperatureSource.normals.${monthDay}`,
            "Historical calendar-date water-temperature normals require ordered numeric statistics and at least two qualifying years.",
            "temperature_source_invalid",
          ),
        );
        break;
      }
    }
  }
  if (capability?.status === "unavailable") {
    if (
      !Array.isArray(river.waterTemperatureSources) ||
      river.waterTemperatureSources.length > 0
    ) {
      issues.push(
        issue(
          "waterTemperatureSources",
          "A river marked without accepted measured water temperature must not carry placeholder temperature sources.",
          "temperature_source_invalid",
        ),
      );
    }
    return;
  }
  const ids = new Set<string>();
  const priorities = new Set<number>();
  for (
    const [index, source] of (river.waterTemperatureSources ?? []).entries()
  ) {
    const field = `waterTemperatureSources[${index}]`;
    if (!hasText(source.sourceId) || ids.has(source.sourceId)) {
      issues.push(
        issue(
          `${field}.sourceId`,
          "Temperature source IDs must be present and unique.",
          "temperature_source_invalid",
        ),
      );
    }
    ids.add(source.sourceId);
    if (
      !["USGS", "MONITOR_MY_WATERSHED", "NOAA_NDBC"].includes(
        source.provider,
      ) ||
      !hasText(source.siteId) || !hasText(source.name)
    ) {
      issues.push(
        issue(
          field,
          "Measured temperature sources require a supported provider, site ID, and name.",
          "temperature_source_invalid",
        ),
      );
    }
    if (
      source.provider === "MONITOR_MY_WATERSHED" && !hasText(source.seriesId)
    ) {
      issues.push(
        issue(
          `${field}.seriesId`,
          "Monitor My Watershed sources require an audited series ID.",
          "temperature_source_invalid",
        ),
      );
    }
    if (
      !Number.isInteger(source.priority) || source.priority < 1 ||
      priorities.has(source.priority)
    ) {
      issues.push(
        issue(
          `${field}.priority`,
          "Temperature priorities must be unique positive integers.",
          "temperature_source_invalid",
        ),
      );
    }
    priorities.add(source.priority);
    if (
      !hasNumber(source.minValidF) || !hasNumber(source.maxValidF) ||
      source.minValidF >= source.maxValidF ||
      source.minValidF < 25 || source.maxValidF > 95
    ) {
      issues.push(
        issue(
          field,
          "Temperature physical bounds are invalid.",
          "temperature_source_invalid",
        ),
      );
    }
    if (
      !hasNumber(source.maxAgeHours) || source.maxAgeHours <= 0 ||
      !hasNumber(source.smoothingWindowHours) ||
      source.smoothingWindowHours <= 0 ||
      !hasNumber(source.maxRateChangeFPerHour) ||
      source.maxRateChangeFPerHour <= 0 ||
      !hasNumber(source.maxPeerDifferenceF) || source.maxPeerDifferenceF <= 0
    ) {
      issues.push(
        issue(
          field,
          "Temperature freshness and QA limits must be positive.",
          "temperature_source_invalid",
        ),
      );
    }
    if (!hasText(source.reachNotes) || !hasText(source.attribution)) {
      issues.push(
        issue(
          field,
          "Temperature reach notes and attribution are required.",
          "temperature_source_invalid",
        ),
      );
    }
  }
  if (
    !Array.isArray(river.waterTemperatureSources) ||
    river.waterTemperatureSources.length === 0
  ) {
    issues.push(
      issue(
        "waterTemperatureSources",
        "At least one audited measured water-temperature source is required before a river can be supported.",
        "temperature_source_invalid",
      ),
    );
  } else if (
    river.waterTemperatureSources.filter((source) => source.role === "primary")
      .length !== 1
  ) {
    issues.push(
      issue(
        "waterTemperatureSources",
        "Exactly one configured water-temperature source must be primary.",
        "temperature_source_invalid",
      ),
    );
  }
}

function validateTurbiditySources(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  const sources = river.turbiditySources ?? [];
  const capability = river.conditionDataCapabilities?.turbidity;
  if (sources.length === 0) {
    if (capability?.status === "available") {
      issues.push(issue(
        "turbiditySources",
        "A river marked with available turbidity requires an accepted source.",
        "config_source_invalid",
      ));
    }
    return;
  }
  if (capability?.status !== "available") {
    issues.push(issue(
      "conditionDataCapabilities.turbidity",
      "Configured turbidity sources require an explicit available capability.",
      "config_invalid_value",
    ));
  }
  const ids = new Set<string>();
  const priorities = new Set<number>();
  sources.forEach((source, index) => {
    const field = `turbiditySources[${index}]`;
    if (!hasText(source.sourceId) || ids.has(source.sourceId)) {
      issues.push(issue(
        `${field}.sourceId`,
        "Turbidity source IDs must be present and unique.",
        "config_source_invalid",
      ));
    }
    ids.add(source.sourceId);
    if (
      source.provider !== "USGS" || source.parameterCode !== "63680" ||
      !hasText(source.siteId) || !hasText(source.name) ||
      !hasText(source.displayLabel)
    ) {
      issues.push(issue(
        field,
        "Turbidity sources require USGS parameter 63680, a site ID, name, and display label.",
        "config_source_invalid",
      ));
    }
    if (
      !Number.isInteger(source.priority) || source.priority < 1 ||
      priorities.has(source.priority) || !hasNumber(source.maxAgeHours) ||
      source.maxAgeHours <= 0
    ) {
      issues.push(issue(
        field,
        "Turbidity priority must be unique and freshness limits must be positive.",
        "config_source_invalid",
      ));
    }
    priorities.add(source.priority);
    if (!hasText(source.reachNotes) || !hasText(source.attribution)) {
      issues.push(issue(
        field,
        "Turbidity reach notes and attribution are required.",
        "config_source_invalid",
      ));
    }
  });
}

function validateWeatherPoints(
  river: RiverProfile,
  issues: RiverRunValidationIssue[],
): void {
  if (!Array.isArray(river.weatherPoints) || river.weatherPoints.length === 0) {
    issues.push(
      issue(
        "weatherPoints",
        "At least one weather point is required.",
        "config_source_invalid",
      ),
    );
    return;
  }
  if (
    river.weatherPoints.filter((point) => point.role === "primary").length !== 1
  ) {
    issues.push(
      issue(
        "weatherPoints",
        "Exactly one weather point must be primary.",
        "config_source_invalid",
      ),
    );
  }
  const ids = new Set<string>();
  river.weatherPoints.forEach((point, index) => {
    if (
      !hasText(point.weatherPointId) || ids.has(point.weatherPointId) ||
      !isValidLat(point.lat) || !isValidLon(point.lon)
    ) {
      issues.push(
        issue(
          `weatherPoints[${index}]`,
          "Weather point IDs must be unique and coordinates valid.",
          "config_source_invalid",
        ),
      );
    }
    ids.add(point.weatherPointId);
  });
}

export function validateRunProfile(
  run: RiverRunProfile,
  river?: RiverProfile,
): RunValidationResult {
  const issues: RiverRunValidationIssue[] = [];
  const visibilityIssues: RiverRunValidationIssue[] = [];
  if (!hasText(run.runId)) issues.push(issue("runId", "Run ID is required."));
  if (!hasText(run.riverId)) {
    issues.push(issue("riverId", "Run river ID is required."));
  }
  if (!hasText(run.biologyProfileId)) {
    issues.push(
      issue("biologyProfileId", "Run biology profile ID is required."),
    );
  }
  if (river && run.riverId !== river.riverId) {
    issues.push(
      issue(
        "riverId",
        "Run river ID must match the supplied river.",
        "config_invalid_value",
      ),
    );
  }
  if (!hasText(run.displayName)) {
    issues.push(issue("displayName", "Run display name is required."));
  }
  if (!includes(SPECIES, run.species)) {
    issues.push(
      issue("species", "Run species is not supported.", "config_invalid_value"),
    );
  }
  if (!includes(SEASONS, run.season)) {
    issues.push(
      issue("season", "Run season is not supported.", "config_invalid_value"),
    );
  }
  if (!includes(RUN_TYPES, run.runType)) {
    issues.push(
      issue("runType", "Run type is not supported.", "config_invalid_value"),
    );
  }
  validateMovementEngine(run, issues);
  validateRunDates(run, issues);
  validateHistoricalPresence(run, issues);
  validatePrimitiveCapabilities(run, issues);
  validateSeasonalZonePlan(run, river, issues);
  if (run.seasonalZoneReachIds) {
    const foundationReachIds = new Set(
      river?.foundation?.reaches.map((reach) => reach.reachId) ?? [],
    );
    if (
      run.seasonalZoneReachIds.length === 0 ||
      new Set(run.seasonalZoneReachIds).size !==
        run.seasonalZoneReachIds.length ||
      run.seasonalZoneReachIds.some((reachId) =>
        !foundationReachIds.has(reachId)
      )
    ) {
      issues.push(issue(
        "seasonalZoneReachIds",
        "Seasonal Zone reach IDs must be unique references to the river foundation.",
        "config_source_reference_missing",
      ));
    }
  }
  for (const context of river?.presentationContexts ?? []) {
    if (!context.foundationReachIds) continue;
    const allowedRunReachIds = new Set(
      run.seasonalZoneReachIds ??
        river?.foundation?.reaches.map((reach) => reach.reachId) ?? [],
    );
    const hasMigratoryOverlap = context.foundationReachIds.some((reachId) => {
      if (!allowedRunReachIds.has(reachId)) return false;
      const reach = river?.foundation?.reaches.find((candidate) =>
        candidate.reachId === reachId
      );
      return reach && reach.role !== "harbor" && reach.role !== "mouth_context";
    });
    if (!hasMigratoryOverlap) {
      issues.push(issue(
        `presentationContexts.${context.state}.foundationReachIds`,
        "Every presentation state must overlap the run's accessible Seasonal Zone corridor.",
        "config_source_reference_missing",
      ));
    }
  }
  const pushAvailable = run.primitiveCapabilities?.push.status === "available";
  const fishabilityAvailable =
    run.primitiveCapabilities?.fishability.status === "available";
  const timingAvailable =
    run.primitiveCapabilities?.migrationTiming.status === "available";
  const activityAvailable =
    run.primitiveCapabilities?.activity.status === "available";
  const observedActivityAvailable = activityAvailable &&
    (run.activity?.dataMode ?? "observed_river") === "observed_river";
  const pushRequiresTemperature = pushAvailable &&
    (run.push?.model !== "direct_event_state" ||
      run.push.directEvent?.temperature !== "disabled");
  const pushRequiresHydraulics = pushAvailable &&
    (run.push?.model !== "direct_event_state" ||
      run.push.directEvent?.hydraulic !== "disabled");
  if (river) {
    if (
      (pushRequiresHydraulics || fishabilityAvailable || timingAvailable) &&
      river.conditionDataCapabilities.hydraulics.status !== "available"
    ) {
      issues.push(
        issue(
          "primitiveCapabilities",
          "Available Push, Fishability, or Migration Timing requires an accepted river hydraulic source.",
          "config_source_reference_missing",
        ),
      );
    }
    if (
      (pushRequiresTemperature || timingAvailable) &&
      river.conditionDataCapabilities.waterTemperature.status !== "available"
    ) {
      issues.push(
        issue(
          "primitiveCapabilities",
          "Push and Migration Timing require accepted measured water temperature.",
          "config_source_reference_missing",
        ),
      );
    }
    if (
      observedActivityAvailable && (
        (run.activity!.weights.riverBehavior > 0 &&
          river.conditionDataCapabilities.hydraulics.status !== "available") ||
        (run.activity!.weights.waterTemperature > 0 &&
          river.conditionDataCapabilities.waterTemperature.status !==
            "available")
      )
    ) {
      issues.push(
        issue(
          "primitiveCapabilities.activity",
          "Observed-river Activity requires every measured capability assigned positive scoring weight.",
          "config_source_reference_missing",
        ),
      );
    }
  }
  if (pushAvailable || timingAvailable) {
    validatePushRules(run, river, issues);
  } else {
    validateUnsupportedField(run.push, "push", issues);
  }
  if (
    pushRequiresTemperature || timingAvailable ||
    (observedActivityAvailable && run.activity!.weights.waterTemperature > 0)
  ) {
    validateRunTemperaturePolicy(run, river, issues);
  } else {validateUnsupportedField(
      run.waterTemperature,
      "waterTemperature",
      issues,
    );}
  if (fishabilityAvailable) {
    validateFishabilityBasis(run, river, issues);
  } else {
    validateUnsupportedField(run.fishabilityBands, "fishabilityBands", issues);
    validateUnsupportedField(run.baselineCoverage, "baselineCoverage", issues);
  }
  if (timingAvailable) {
    validateConditionsSuggestPolicy(run, river, issues);
  } else {
    validateUnsupportedField(
      run.conditionsSuggest,
      "conditionsSuggest",
      issues,
    );
  }
  if (activityAvailable) validateActivityRules(run, river, issues);
  else validateUnsupportedField(run.activity, "activity", issues);
  validateAuditFields(run, issues);
  validatePublicAuditGate(run, visibilityIssues);

  const valid = issues.every((item) => item.severity !== "error");
  const publicVisible = valid &&
    visibilityIssues.every((item) => item.severity !== "error");
  return {
    kind: "run",
    riverId: run.riverId,
    runId: run.runId,
    valid,
    publicVisible,
    issues: [...issues, ...visibilityIssues],
  };
}

function validateSeasonalZonePlan(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
) {
  const plan = run.seasonalZonePlan;
  if (!plan) return;
  if (!hasText(plan.version) || !hasText(plan.evidenceNotes)) {
    issues.push(issue(
      "seasonalZonePlan",
      "Seasonal Zone plan requires a version and evidence notes.",
      "config_required_field_missing",
    ));
  }
  if (
    plan.earlyApproach &&
    (!hasText(plan.earlyApproach.label) ||
      !hasText(plan.earlyApproach.sourceNotes))
  ) {
    issues.push(issue(
      "seasonalZonePlan.earlyApproach",
      "Early approach context requires a label and source notes.",
      "config_source_invalid",
    ));
  }
  if (
    plan.winterHoldingGuidance &&
    (run.runType !== "holding" ||
      plan.winterHoldingGuidance.preferredStartReachIds.length === 0 ||
      new Set(plan.winterHoldingGuidance.preferredStartReachIds).size !==
        plan.winterHoldingGuidance.preferredStartReachIds.length ||
      !hasText(plan.winterHoldingGuidance.activityScopeCopy) ||
      !hasText(plan.winterHoldingGuidance.sourceNotes))
  ) {
    issues.push(issue(
      "seasonalZonePlan.winterHoldingGuidance",
      "Winter holding guidance requires unique preferred reaches, public scope copy, source notes, and a holding run.",
      "config_source_invalid",
    ));
  }
  const foundation = new Map(
    (river?.foundation?.reaches ?? []).map((reach) => [reach.reachId, reach]),
  );
  const runLimit = run.seasonalZoneReachIds
    ? new Set(run.seasonalZoneReachIds)
    : null;
  for (const [phase, reachIds] of Object.entries(plan.phases)) {
    if (
      reachIds.length === 0 ||
      new Set(reachIds).size !== reachIds.length ||
      reachIds.some((reachId) =>
        !foundation.has(reachId) || (runLimit && !runLimit.has(reachId))
      )
    ) {
      issues.push(issue(
        `seasonalZonePlan.phases.${phase}`,
        "Every phase requires unique reach IDs inside the river and species corridor.",
        "config_source_reference_missing",
      ));
    }
    if (
      reachIds.some((reachId) =>
        foundation.get(reachId)?.role === "mouth_context"
      )
    ) {
      issues.push(issue(
        `seasonalZonePlan.phases.${phase}`,
        "Nearby-water mouth context cannot be used as an active in-river phase reach.",
        "config_invalid_value",
      ));
    }
  }
  const beginningReachIds = new Set(plan.phases.beginning);
  if (
    plan.winterHoldingGuidance?.preferredStartReachIds.some((reachId) =>
      !beginningReachIds.has(reachId) ||
      !foundation.has(reachId) ||
      foundation.get(reachId)?.role === "mouth_context"
    )
  ) {
    issues.push(issue(
      "seasonalZonePlan.winterHoldingGuidance.preferredStartReachIds",
      "Preferred winter starting reaches must remain inside the active audited holding corridor.",
      "config_source_reference_missing",
    ));
  }
  if (run.runType === "holding") {
    for (const [phase, reachIds] of Object.entries(plan.phases)) {
      if (
        reachIds.length !== plan.phases.beginning.length ||
        reachIds.some((reachId, index) =>
          reachId !== plan.phases.beginning[index]
        )
      ) {
        issues.push(issue(
          `seasonalZonePlan.phases.${phase}`,
          "Holding plans must retain the same audited corridor through every active phase.",
          "config_invalid_value",
        ));
      }
    }
  } else {
    for (
      const phase of [
        "buildingEarly",
        "buildingEstablished",
        "buildingBroad",
      ] as const
    ) {
      if (
        !plan.phases[phase].some((reachId) => beginningReachIds.has(reachId))
      ) {
        continue;
      }
      issues.push(issue(
        `seasonalZonePlan.phases.${phase}`,
        "Building must shift away from every Before Migration/Beginning approach reach.",
        "config_invalid_value",
      ));
    }
  }
}

function validateActivityRules(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
): void {
  const rules = run.activity;
  if (!rules) {
    issues.push(
      issue(
        "activity",
        "Available Activity Outlook requires species rules.",
        "config_required_field_missing",
      ),
    );
    return;
  }
  const expectedProfileBySpecies: Partial<
    Record<RiverRunProfile["species"], ActivityRules["profile"]>
  > = {
    chinook_salmon: "chinook_fall_reaction",
    coho_salmon: "coho_fall_reaction",
    steelhead: run.runType === "holding" || run.runType === "winter_run"
      ? "steelhead_winter_holding"
      : "steelhead_feeding",
    lake_run_brown_trout: run.runType === "holding"
      ? "brown_trout_winter_holding"
      : "brown_trout_fall_reaction",
  };
  const expectedProfile = expectedProfileBySpecies[run.species];
  if (expectedProfile && rules.profile !== expectedProfile) {
    issues.push(
      issue(
        "activity.profile",
        `Activity profile ${rules.profile} is incompatible with ${run.species}; expected ${expectedProfile}.`,
        "config_invalid_value",
      ),
    );
  }
  const weights = Object.values(rules.weights);
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (
    weights.some((value) => !Number.isFinite(value) || value < 0) ||
    Math.abs(total - 1) > 0.0001
  ) {
    issues.push(
      issue(
        "activity.weights",
        "Activity component weights must be non-negative and sum to 1.",
        "config_invalid_value",
      ),
    );
  }
  if (
    rules.dataMode === "weather_only" &&
    (rules.weights.waterTemperature !== 0 ||
      rules.weights.riverBehavior !== 0 ||
      rules.weights.light <= 0 || rules.weights.weather <= 0)
  ) {
    issues.push(
      issue(
        "activity.weights",
        "Weather-only Activity must assign zero weight to water temperature and river behavior and positive weight to light and weather.",
        "config_invalid_value",
      ),
    );
  }
  if (
    rules.caps.weatherOnlyEvidenceScale !== undefined &&
    (rules.dataMode !== "weather_only" ||
      !Number.isFinite(rules.caps.weatherOnlyEvidenceScale) ||
      rules.caps.weatherOnlyEvidenceScale <= 0 ||
      rules.caps.weatherOnlyEvidenceScale > 1)
  ) {
    issues.push(
      issue(
        "activity.caps.weatherOnlyEvidenceScale",
        "The weather-only evidence scale must be greater than 0 and at most 1, and is valid only in weather-only mode.",
        "config_invalid_value",
      ),
    );
  }
  if (
    rules.dataMode === "weather_only" &&
    rules.caps.weatherOnlyTomorrowMaximum !== undefined &&
    (!Number.isFinite(rules.caps.weatherOnlyTomorrowMaximum) ||
      rules.caps.weatherOnlyTomorrowMaximum < 1 ||
      rules.caps.weatherOnlyTomorrowMaximum >
        (rules.caps.weatherOnlyMaximum ?? 100))
  ) {
    issues.push(
      issue(
        "activity.caps.weatherOnlyTomorrowMaximum",
        "The weather-only tomorrow maximum must be between 1 and today's maximum.",
        "config_invalid_value",
      ),
    );
  }
  if (rules.dataMode === "weather_only" && rules.inputReach) {
    if (
      rules.inputReach.reachIds.length === 0 ||
      rules.inputReach.weatherPointIds.length === 0 ||
      rules.inputReach.hydraulicSourceIds.length > 0 ||
      rules.inputReach.waterTemperatureSourceIds.length > 0 ||
      !hasText(rules.inputReach.notes)
    ) {
      issues.push(
        issue(
          "activity.inputReach",
          "Weather-only Activity must name its represented reach and weather point, omit river/temperature sources, and document the reach limitation.",
          "config_invalid_value",
        ),
      );
    }
  }
  if ((rules.dataMode ?? "observed_river") === "observed_river") {
    if (
      rules.confidenceCeiling !== undefined &&
      rules.confidenceCeiling !== "Limited"
    ) {
      issues.push(issue(
        "activity.confidenceCeiling",
        "Observed Activity confidence ceiling must be Limited when configured.",
        "config_invalid_value",
      ));
    }
    if (
      rules.minimumInputContract !== undefined &&
      !["adaptive", "weather_and_one_measured_river_input"].includes(
        rules.minimumInputContract,
      )
    ) {
      issues.push(issue(
        "activity.minimumInputContract",
        "Observed Activity has an invalid minimum input contract.",
        "config_invalid_value",
      ));
    }
    if (
      rules.minimumInputContract === "weather_and_one_measured_river_input" &&
      !rules.inputReach
    ) {
      issues.push(issue(
        "activity.inputReach",
        "A fail-closed observed Activity contract must explicitly name its reach and scoring sources.",
        "config_required_field_missing",
      ));
    } else if (
      rules.inputReach && (
        rules.inputReach.reachIds.length === 0 ||
        rules.inputReach.weatherPointIds.length === 0 ||
        (rules.weights.riverBehavior > 0 &&
          rules.inputReach.hydraulicSourceIds.length === 0) ||
        (rules.weights.waterTemperature > 0 &&
          rules.inputReach.waterTemperatureSourceIds.length === 0) ||
        (rules.weights.riverBehavior === 0 &&
          rules.inputReach.hydraulicSourceIds.length > 0) ||
        (rules.weights.waterTemperature === 0 &&
          rules.inputReach.waterTemperatureSourceIds.length > 0) ||
        !hasText(rules.inputReach.notes)
      )
    ) {
      issues.push(issue(
        "activity.inputReach",
        "Observed Activity must name its represented reach, weather point, and exactly the measured sources assigned positive scoring weight.",
        "config_invalid_value",
      ));
    } else if (rules.inputReach && river) {
      const missingReference = rules.inputReach.reachIds.some((id) =>
        !river.foundation?.reaches.some((reach) =>
          reach.reachId === id
        )
      ) ||
        rules.inputReach.hydraulicSourceIds.some((id) =>
          !river.hydraulicSources.some((source) => source.sourceId === id)
        ) ||
        rules.inputReach.waterTemperatureSourceIds.some((id) =>
          !river.waterTemperatureSources.some((source) =>
            source.sourceId === id
          )
        ) ||
        rules.inputReach.weatherPointIds.some((id) =>
          !river.weatherPoints.some((point) => point.weatherPointId === id)
        );
      if (missingReference) {
        issues.push(issue(
          "activity.inputReach",
          "Observed Activity input scope references an unknown reach or source.",
          "config_source_reference_missing",
        ));
      }
    }
  }
  if (rules.hydraulicTrend) {
    const ordered = [
      rules.hydraulicTrend.rising24h,
      rules.hydraulicTrend.meaningfulRise24h,
      rules.hydraulicTrend.sharpRise24h,
    ];
    if (
      ordered.some((threshold) =>
        !Number.isFinite(threshold.absolute) || threshold.absolute <= 0 ||
        !Number.isFinite(threshold.percent) || threshold.percent <= 0
      ) || ordered[0].absolute > ordered[1].absolute ||
      ordered[1].absolute > ordered[2].absolute ||
      ordered[0].percent > ordered[1].percent ||
      ordered[1].percent > ordered[2].percent
    ) {
      issues.push(issue(
        "activity.hydraulicTrend",
        "Activity hydraulic thresholds must be positive and ordered from rising through sharp rise.",
        "config_invalid_value",
      ));
    }
  }
  const temperatures = rules.temperature;
  if (
    !(temperatures.coldF < temperatures.preferredMinF &&
      temperatures.preferredMinF < temperatures.preferredMaxF &&
      temperatures.preferredMaxF < temperatures.warmF &&
      temperatures.warmF < temperatures.barrierF)
  ) {
    issues.push(
      issue(
        "activity.temperature",
        "Activity temperature thresholds must be strictly ordered.",
        "config_invalid_value",
      ),
    );
  }
  if (!hasText(rules.version) || !hasText(rules.evidenceNotes)) {
    issues.push(
      issue(
        "activity",
        "Activity rules require versioned evidence notes.",
        "audit_notes_missing",
      ),
    );
  }
  if (rules.scopeCopy !== undefined && !hasText(rules.scopeCopy)) {
    issues.push(
      issue(
        "activity.scopeCopy",
        "Configured Activity reach scope copy cannot be empty.",
        "config_invalid_value",
      ),
    );
  }
  if (
    rules.earlySeasonScopeCopy !== undefined &&
    !hasText(rules.earlySeasonScopeCopy)
  ) {
    issues.push(
      issue(
        "activity.earlySeasonScopeCopy",
        "Configured early-season Activity reach copy cannot be empty.",
        "config_invalid_value",
      ),
    );
  }
  if (
    rules.caps.taperingPenalty !== undefined &&
    (!Number.isFinite(rules.caps.taperingPenalty) ||
      rules.caps.taperingPenalty < 0 || rules.caps.taperingPenalty > 100)
  ) {
    issues.push(
      issue(
        "activity.caps.taperingPenalty",
        "Activity tapering penalty must be between 0 and 100 points.",
        "config_invalid_value",
      ),
    );
  }
  if (rules.stageResponseAdjustment) {
    const allowedStages = new Set([
      "pre_run",
      "beginning",
      "building",
      "peak",
      "tapering",
      "ending",
      "post_run",
    ]);
    const invalid = Object.entries(rules.stageResponseAdjustment).some(
      ([stage, value]) =>
        !allowedStages.has(stage) || !Number.isFinite(value) || value < -40 ||
        value > 40,
    );
    if (invalid) {
      issues.push(
        issue(
          "activity.stageResponseAdjustment",
          "Activity stage response adjustments must use known stages and stay between -40 and 40 points.",
          "config_invalid_value",
        ),
      );
    }
    if (
      rules.caps.stageResponseMaximum === undefined ||
      !Number.isFinite(rules.caps.stageResponseMaximum) ||
      rules.caps.stageResponseMaximum < 1 ||
      rules.caps.stageResponseMaximum > 100
    ) {
      issues.push(
        issue(
          "activity.caps.stageResponseMaximum",
          "Activity with stage response adjustments requires a true maximum between 1 and 100.",
          "config_invalid_value",
        ),
      );
    }
  }
  if (
    rules.dataMode === "weather_only" &&
    (rules.caps.weatherOnlyMaximum === undefined ||
      !Number.isFinite(rules.caps.weatherOnlyMaximum) ||
      rules.caps.weatherOnlyMaximum < 1 ||
      rules.caps.weatherOnlyMaximum > 100)
  ) {
    issues.push(
      issue(
        "activity.caps.weatherOnlyMaximum",
        "Weather-only Activity requires a maximum between 1 and 100.",
        "config_invalid_value",
      ),
    );
  }
  if (rules.caps.lifecycleRamp) {
    const ramp = rules.caps.lifecycleRamp;
    const validMonthDay = /^\d{2}-\d{2}$/;
    if (
      !validMonthDay.test(ramp.peakEnd) ||
      !validMonthDay.test(ramp.taperingEnd) ||
      !validMonthDay.test(ramp.endingEnd)
    ) {
      issues.push(
        issue(
          "activity.caps.lifecycleRamp",
          "Activity lifecycle ramp dates must use MM-DD format.",
          "config_invalid_value",
        ),
      );
    }
  }
  if (
    rules.caps.warmWaterMaximum !== undefined &&
    (!Number.isFinite(rules.caps.warmWaterMaximum) ||
      rules.caps.warmWaterMaximum < 1 ||
      rules.caps.warmWaterMaximum > 69)
  ) {
    issues.push(
      issue(
        "activity.caps.warmWaterMaximum",
        "An audited warm-water Activity maximum must stay between 1 and 69.",
        "config_invalid_value",
      ),
    );
  }
}

function validatePrimitiveCapabilities(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  const allowedReasons = new Set([
    "no_accepted_hydraulic_source",
    "no_accepted_water_temperature_source",
    "no_accepted_hydraulic_or_water_temperature_source",
    "no_accepted_historical_baseline",
    "no_accepted_activity_calibration",
    "not_applicable_to_holding",
  ]);
  for (
    const field of [
      "migrationStage",
      "activity",
      "fishInRiver",
      "fishability",
      "migrationTiming",
      "push",
    ] as const
  ) {
    const capability = run.primitiveCapabilities?.[field];
    if (
      !capability || !["available", "unavailable"].includes(capability.status)
    ) {
      issues.push(
        issue(
          `primitiveCapabilities.${field}`,
          "Primitive capability must be explicit.",
          "config_invalid_value",
        ),
      );
      continue;
    }
    if (
      capability.status === "unavailable" &&
      (!allowedReasons.has(capability.reason) || !hasText(capability.notes))
    ) {
      issues.push(
        issue(
          `primitiveCapabilities.${field}`,
          "Unavailable primitives require a supported reason and evidence note.",
          "audit_notes_missing",
        ),
      );
    }
    if (
      capability.status === "unavailable" && capability.publicCopy &&
      (!hasText(capability.publicCopy.headline) ||
        !hasText(capability.publicCopy.detail) ||
        !hasText(capability.publicCopy.tip))
    ) {
      issues.push(
        issue(
          `primitiveCapabilities.${field}.publicCopy`,
          "Unavailable primitive public copy requires a headline, detail, and tip.",
          "audit_notes_missing",
        ),
      );
    }
  }
}

function validateUnsupportedField(
  value: unknown,
  field: string,
  issues: RiverRunValidationIssue[],
): void {
  if (value != null) {
    issues.push(
      issue(
        field,
        "Unavailable primitives must omit calibration fields rather than carry placeholder values.",
        "config_invalid_value",
      ),
    );
  }
}

function validatePushRules(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
): void {
  const rules = run.push;
  if (
    !rules || !hasText(rules.version) || !hasText(rules.evidenceNotes) ||
    !hasText(rules.sourceNotes)
  ) {
    issues.push(
      issue(
        "push",
        "Push requires versioned rules plus evidence and source notes.",
        "config_invalid_value",
      ),
    );
    return;
  }
  if (
    rules.model === "direct_event_state" &&
    (!rules.directEvent || rules.directEvent.persistenceHours !== 48 ||
      !hasNumber(rules.directEvent.buildingCoolingF) ||
      !hasNumber(rules.directEvent.coolingF) ||
      !hasNumber(rules.directEvent.strongCoolingF) ||
      rules.directEvent.buildingCoolingF <= 0 ||
      rules.directEvent.buildingCoolingF >= rules.directEvent.coolingF ||
      rules.directEvent.coolingF >= rules.directEvent.strongCoolingF ||
      !hasNumber(rules.directEvent.fullRetentionFraction) ||
      !hasNumber(rules.directEvent.minimumRetentionFraction) ||
      rules.directEvent.minimumRetentionFraction <= 0 ||
      rules.directEvent.fullRetentionFraction <=
        rules.directEvent.minimumRetentionFraction ||
      rules.directEvent.fullRetentionFraction > 1 ||
      !["trigger", "disabled"].includes(rules.directEvent.hydraulic) ||
      !["trigger_and_constraint", "constraint_only", "disabled"].includes(
        rules.directEvent.temperature,
      ) ||
      (rules.directEvent.evidenceConfidence !== undefined &&
        !["standard", "lower"].includes(
          rules.directEvent.evidenceConfidence,
        )) ||
      (rules.directEvent.maximumLevel !== undefined &&
        ![1, 2, 3].includes(rules.directEvent.maximumLevel)) ||
      (rules.directEvent.evidenceConfidence === "lower" &&
        (rules.directEvent.maximumLevel === undefined ||
          rules.directEvent.maximumLevel > 2 ||
          rules.directEvent.hydraulic !== "trigger" ||
          rules.directEvent.temperature !== "disabled" ||
          !hasText(rules.directEvent.limitationCopy))) ||
      (rules.directEvent.hydraulic === "disabled" &&
        rules.directEvent.temperature === "disabled"))
  ) {
    issues.push(
      issue(
        "push.directEvent",
        "Direct-event Push requires an ordered cooling threshold, a 48-hour persistence window, at least one direct signal, and a capped flow-only public limitation for lower-confidence evidence.",
        "config_invalid_value",
      ),
    );
  }
  const primary =
    river?.hydraulicSources.find((source) => source.role === "primary") ?? null;
  if (
    !includes(METRICS, rules.hydraulic.metric) ||
    !hasText(rules.hydraulic.sourceLabel) ||
    (primary && rules.hydraulic.metric !== primary.primaryMetric)
  ) {
    issues.push(
      issue(
        "push.hydraulic.metric",
        "Push must use the configured primary hydraulic metric.",
        "config_invalid_value",
      ),
    );
  }
  const rises = [
    rules.hydraulic.rising24h,
    rules.hydraulic.meaningfulRise24h,
    rules.hydraulic.sharpRise24h,
  ];
  if (
    rises.some((threshold) =>
      !hasNumber(threshold.absolute) || threshold.absolute <= 0 ||
      !hasNumber(threshold.percent) || threshold.percent <= 0
    ) ||
    !(rises[0].absolute < rises[1].absolute &&
      rises[1].absolute < rises[2].absolute) ||
    !(rises[0].percent < rises[1].percent &&
      rises[1].percent < rises[2].percent)
  ) {
    issues.push(
      issue(
        "push.hydraulic",
        "Push rise thresholds must be positive and strictly increase for both absolute and relative change.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasNumber(rules.hydraulic.lowValue) ||
    !hasNumber(rules.hydraulic.highValue) ||
    !hasNumber(rules.hydraulic.severeHighValue) ||
    rules.hydraulic.lowValue <= 0 ||
    !(rules.hydraulic.lowValue < rules.hydraulic.highValue &&
      rules.hydraulic.highValue < rules.hydraulic.severeHighValue)
  ) {
    issues.push(
      issue(
        "push.hydraulic",
        "Push low, high, and severe-high values must be ordered.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasNumber(rules.rain.meaningful48hIn) ||
    !hasNumber(rules.rain.strong48hIn) ||
    !hasNumber(rules.rain.heavy48hIn) ||
    rules.rain.meaningful48hIn <= 0 ||
    !(rules.rain.meaningful48hIn < rules.rain.strong48hIn &&
      rules.rain.strong48hIn < rules.rain.heavy48hIn)
  ) {
    issues.push(
      issue(
        "push.rain",
        "Push rain thresholds must be present and strictly increasing.",
        "config_invalid_value",
      ),
    );
  }
  const temperature = rules.temperature;
  if (
    !hasText(temperature.suitabilityLabel) ||
    !hasNumber(temperature.supportiveMinF) ||
    !hasNumber(temperature.supportiveMaxF) ||
    !hasNumber(temperature.tooWarmF) ||
    !hasNumber(temperature.migrationBarrierF) ||
    temperature.supportiveMinF < 32 ||
    temperature.migrationBarrierF > 85 ||
    !(temperature.supportiveMinF < temperature.supportiveMaxF &&
      temperature.supportiveMaxF < temperature.tooWarmF &&
      temperature.tooWarmF < temperature.migrationBarrierF)
  ) {
    issues.push(
      issue(
        "push.temperature",
        "Push temperature thresholds must progress from supportive minimum through migration barrier.",
        "config_invalid_value",
      ),
    );
  }
  const caps = Object.values(rules.caps);
  if (
    caps.some((cap) => !hasNumber(cap) || cap < 0 || cap > 100) ||
    rules.caps.staleGauge > 55 ||
    rules.caps.unknownTrend > 49 ||
    rules.caps.tooWarm > 69 ||
    rules.caps.migrationBarrier > 49 ||
    rules.caps.severeHighFlow > 49 ||
    rules.caps.noGaugeResponse > 69 ||
    rules.caps.outsideExtendedWindow > 69 ||
    (rules.caps.coldHolding != null && rules.caps.coldHolding > 49)
  ) {
    issues.push(
      issue(
        "push.caps",
        "Push caps must be conservative 0-100 values.",
        "config_invalid_value",
      ),
    );
  }
}

function validateMovementEngine(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  if (!includes(MOVEMENT_ENGINES, run.movementEngineId)) {
    issues.push(
      issue(
        "movementEngineId",
        "Movement engine is unknown.",
        "config_movement_engine_unavailable",
      ),
    );
    return;
  }
  const engine = getMovementEngineDefinition(run.movementEngineId);
  if (!engine.implemented) {
    issues.push(
      issue(
        "movementEngineId",
        "This movement engine is reserved but not implemented; the run fails closed.",
        "config_movement_engine_unavailable",
      ),
    );
  }
  if (
    !engine.supportedSeasons.includes(run.season) ||
    !engine.supportedRunTypes.includes(run.runType)
  ) {
    issues.push(
      issue(
        "movementEngineId",
        "Movement engine, season, and run type are incompatible.",
        "config_invalid_value",
      ),
    );
  }
}

function validateRunDates(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  const fields = [
    "preRunStart",
    "stagingStart",
    "start",
    "beginningEnd",
    "buildingEstablishedStart",
    "peakStart",
    "peak",
    "peakEnd",
    "taperingEnd",
    "end",
    "lateEnd",
    "postRunLateCopyEnd",
  ] as const;
  const values = fields.map((field) => parseMonthDay(run.runWindow?.[field]));
  values.forEach((value, index) => {
    if (value === null) {
      issues.push(
        issue(
          `runWindow.${fields[index]}`,
          `${fields[index]} must be MM-DD.`,
          "config_date_invalid",
        ),
      );
    }
  });
  if (values.some((value) => value === null)) return;
  const parsed = values as number[];
  const offsets = parsed.map((value) => forwardDistance(parsed[0], value));
  const datesProgress = offsets.every((offset, index) => {
    if (index === 0) return true;
    const sameDayPeakStart = fields[index - 1] === "peakStart" &&
      fields[index] === "peak" && offset === offsets[index - 1];
    return sameDayPeakStart || offset > offsets[index - 1];
  });
  if (!datesProgress || offsets.at(-1)! > 366) {
    issues.push(
      issue(
        "runWindow",
        "Run Stage dates must progress from preRunStart through lateEnd, including cross-year runs. peakStart and peak may share a date.",
        "config_date_order_invalid",
      ),
    );
  }
  if (run.runWindow.buildingBroadStart != null) {
    const broadStart = parseMonthDay(run.runWindow.buildingBroadStart);
    const establishedIndex = fields.indexOf("buildingEstablishedStart");
    const peakStartIndex = fields.indexOf("peakStart");
    const broadOffset = broadStart == null
      ? null
      : forwardDistance(parsed[0], broadStart);
    if (
      broadOffset == null ||
      broadOffset <= offsets[establishedIndex] ||
      broadOffset >= offsets[peakStartIndex]
    ) {
      issues.push(
        issue(
          "runWindow.buildingBroadStart",
          "buildingBroadStart must be MM-DD after buildingEstablishedStart and before peakStart.",
          broadStart == null
            ? "config_date_invalid"
            : "config_date_order_invalid",
        ),
      );
    }
  }
  if (run.handoff) {
    const handoffStart = parseMonthDay(run.handoff.start);
    const end = parseMonthDay(run.runWindow.end);
    if (
      run.runType !== "fall_entry" ||
      run.handoff.type !== "winter_holding" ||
      run.handoff.destinationRunType !== "holding" ||
      handoffStart === null || end === null ||
      forwardDistance(end, handoffStart) !== 1 ||
      !hasNumber(run.handoff.retainedPresenceFraction) ||
      run.handoff.retainedPresenceFraction <= 0 ||
      run.handoff.retainedPresenceFraction > 1
    ) {
      issues.push(
        issue(
          "handoff",
          "A fall-entry handoff must begin the day after the migration window ends and retain a documented presence fraction from 0 through 1.",
          "config_invalid_value",
        ),
      );
    }
  }
}

function validateHistoricalPresence(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  const presence = run.historicalPresence;
  if (
    !presence || !Number.isInteger(presence.maximum) ||
    presence.maximum < 1 || presence.maximum > 10
  ) {
    issues.push(
      issue(
        "historicalPresence.maximum",
        "Historical presence maximum must be 1 through 10.",
        "config_invalid_value",
      ),
    );
    return;
  }
  if (run.handoff) {
    const finalAnchor = Array.isArray(presence.anchors)
      ? presence.anchors.at(-1)
      : undefined;
    const start = parseMonthDay(run.runWindow.start);
    const end = parseMonthDay(run.runWindow.end);
    if (
      !finalAnchor || start === null || end === null ||
      finalAnchor.dayOffsetFromStart !== forwardDistance(start, end) ||
      Math.abs(
          finalAnchor.fractionOfMaximum -
            run.handoff.retainedPresenceFraction,
        ) > 0.0001
    ) {
      issues.push(
        issue(
          "historicalPresence.anchors",
          "The final fall-entry presence anchor must land on the final migration day and match the documented handoff fraction.",
          "config_invalid_value",
        ),
      );
    }
  }
  if (
    !includes(
      ["concentrated", "sectional", "broad"] as const,
      presence.distributionScope,
    )
  ) {
    issues.push(
      issue(
        "historicalPresence.distributionScope",
        "Historical presence distribution must be concentrated, sectional, or broad.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasText(presence.curveVersion) || !hasText(presence.evidenceNotes) ||
    !hasText(presence.sourceNotes)
  ) {
    issues.push(
      issue(
        "historicalPresence",
        "The presence curve requires a version, evidence, and sources.",
        "audit_notes_missing",
      ),
    );
  }
  if (!Array.isArray(presence.anchors) || presence.anchors.length < 2) {
    issues.push(
      issue(
        "historicalPresence.anchors",
        "The presence curve requires at least two anchors.",
        "config_invalid_value",
      ),
    );
    return;
  }
  let prior = -1;
  for (const [index, anchor] of presence.anchors.entries()) {
    if (
      !Number.isInteger(anchor.dayOffsetFromStart) ||
      anchor.dayOffsetFromStart < 0 ||
      anchor.dayOffsetFromStart <= prior ||
      !hasNumber(anchor.fractionOfMaximum) ||
      anchor.fractionOfMaximum < 0 || anchor.fractionOfMaximum > 1
    ) {
      issues.push(
        issue(
          `historicalPresence.anchors[${index}]`,
          "Presence anchors must have increasing non-negative day offsets and fractions from 0 to 1.",
          "config_invalid_value",
        ),
      );
    }
    prior = anchor.dayOffsetFromStart;
  }
}

function validateFishabilityBasis(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
): void {
  const bands = run.fishabilityBands;
  if (!bands) {
    issues.push(
      issue(
        "fishabilityBands",
        "Audited reach-specific Fishability bands are required.",
        "config_required_field_missing",
      ),
    );
    return;
  }
  if (!includes(METRICS, bands.metric)) {
    issues.push(
      issue(
        "fishabilityBands.metric",
        "Fishability band metric is invalid.",
        "config_invalid_value",
      ),
    );
  }
  const primaryMetric = river?.hydraulicSources.find((source) =>
    source.role === "primary"
  )?.primaryMetric;
  if (primaryMetric && bands.metric !== primaryMetric) {
    issues.push(
      issue(
        "fishabilityBands.metric",
        "Fishability must use the configured primary hydraulic metric.",
        "config_source_invalid",
      ),
    );
  }
  if (
    !hasText(bands.version) ||
    !hasText(bands.sourceLabel) ||
    !hasText(bands.evidenceNotes) ||
    !hasText(bands.sourceNotes)
  ) {
    issues.push(
      issue(
        "fishabilityBands",
        "Fishability requires version, source label, evidence notes, and source notes.",
        "audit_notes_missing",
      ),
    );
  }
  const thresholds = [
    bands.tooLow?.max,
    bands.lowFishable?.min,
    bands.lowFishable?.max,
    bands.ideal?.min,
    bands.ideal?.max,
    bands.highFishable?.min,
    bands.highFishable?.max,
    bands.blownOut?.min,
  ];
  if (
    thresholds.some((value) => !hasNumber(value) || value < 0) ||
    bands.tooLow.max !== bands.lowFishable.min ||
    bands.lowFishable.min >= bands.lowFishable.max ||
    bands.lowFishable.max > bands.ideal.min ||
    bands.ideal.min >= bands.ideal.max ||
    bands.ideal.max !== bands.highFishable.min ||
    bands.highFishable.min >= bands.highFishable.max ||
    bands.highFishable.max >= bands.blownOut.min
  ) {
    issues.push(
      issue(
        "fishabilityBands",
        "Fishability thresholds must be non-negative, ordered, non-overlapping, and continuous from ideal through high-fishable water.",
        "config_invalid_value",
      ),
    );
  }
  const caps = bands.caps;
  if (
    !caps ||
    !validCap(caps.staleGauge, 55) ||
    !validCap(caps.unknownTrend, 69) ||
    !validCap(caps.veryLow, 45) ||
    !validCap(caps.blownOut, 24) ||
    !validCap(caps.sharpRiseHigh, 40)
  ) {
    issues.push(
      issue(
        "fishabilityBands.caps",
        "Fishability caps are missing or exceed conservative release limits.",
        "config_invalid_value",
      ),
    );
  }

  if (!run.baselineCoverage?.hasPercentileBaselines) {
    issues.push(
      issue(
        "baselineCoverage",
        "Fishability requires seasonal percentile baselines for relative context and calibration.",
        "baseline_missing",
      ),
    );
    return;
  }
  if (!hasText(run.baselineCoverage.version)) {
    issues.push(
      issue(
        "baselineCoverage.version",
        "Baseline coverage requires an explicit version.",
        "baseline_insufficient_history",
      ),
    );
  }
  if (run.baselineCoverage.coveredWindowPercent < 0.9) {
    issues.push(
      issue(
        "baselineCoverage.coveredWindowPercent",
        "Baseline coverage must cover at least 90% of the audited run window.",
        "baseline_insufficient_history",
      ),
    );
  }
  if (run.baselineCoverage.minimumHistoryYears < 5) {
    issues.push(
      issue(
        "baselineCoverage.minimumHistoryYears",
        "Fishability baseline coverage requires at least five distinct years.",
        "baseline_insufficient_history",
      ),
    );
  }
  if (!includes(METRICS, run.baselineCoverage.metric)) {
    issues.push(
      issue(
        "baselineCoverage.metric",
        "Baseline metric is invalid.",
        "config_invalid_value",
      ),
    );
  }
  if (!hasText(run.baselineCoverage.sourceNotes)) {
    issues.push(
      issue(
        "baselineCoverage.sourceNotes",
        "Baseline source notes are required.",
        "audit_notes_missing",
      ),
    );
  }
}

function validateRunTemperaturePolicy(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
): void {
  const policy = run.waterTemperature;
  if (!policy || !Array.isArray(policy.sourcePriority)) {
    issues.push(
      issue(
        "waterTemperature",
        "A water-temperature policy is required.",
        "temperature_source_invalid",
      ),
    );
    return;
  }
  if (
    !hasText(policy.notes) ||
    ![0, 1].includes(policy.upstreamFallbackPositiveSignalCap)
  ) {
    issues.push(
      issue(
        "waterTemperature",
        "Temperature fallback policy and notes are invalid.",
        "temperature_source_invalid",
      ),
    );
  }
  if (new Set(policy.sourcePriority).size !== policy.sourcePriority.length) {
    issues.push(
      issue(
        "waterTemperature.sourcePriority",
        "Temperature source priority cannot contain duplicates.",
        "temperature_source_invalid",
      ),
    );
  }
  if (river) {
    const available = new Set(
      river.waterTemperatureSources.map((source) => source.sourceId),
    );
    policy.sourcePriority.forEach((sourceId, index) => {
      if (!available.has(sourceId)) {
        issues.push(
          issue(
            `waterTemperature.sourcePriority[${index}]`,
            `Temperature source ${sourceId} does not exist on the river.`,
            "config_source_reference_missing",
          ),
        );
      }
    });
  }
  if (policy.sourcePriority.length === 0) {
    issues.push(
      issue(
        "waterTemperature.sourcePriority",
        "At least one audited measured water-temperature source is required.",
        "temperature_source_invalid",
      ),
    );
  }
}

function validateConditionsSuggestPolicy(
  run: RiverRunProfile,
  river: RiverProfile | undefined,
  issues: RiverRunValidationIssue[],
): void {
  const policy = run.conditionsSuggest;
  if (!policy || !hasText(policy.baselineVersion)) {
    issues.push(
      issue(
        "conditionsSuggest",
        "Conditions Suggest requires a versioned historical baseline.",
        "conditions_baseline_missing",
      ),
    );
    return;
  }
  if (
    !Number.isInteger(policy.finalCheckpointDaysAfterPeak) ||
    policy.finalCheckpointDaysAfterPeak < 0 ||
    policy.finalCheckpointDaysAfterPeak > 45
  ) {
    issues.push(
      issue(
        "conditionsSuggest.finalCheckpointDaysAfterPeak",
        "Run Timing's final checkpoint offset must be from 0 through 45 days after the peak reference.",
        "config_invalid_value",
      ),
    );
  }
  const gaugeWeight = policy.gaugeWeight ?? 0.6;
  const temperatureWeight = policy.waterTemperatureWeight ?? 0.4;
  if (
    !hasNumber(gaugeWeight) || !hasNumber(temperatureWeight) ||
    gaugeWeight < 0 || gaugeWeight > 1 ||
    temperatureWeight < 0 || temperatureWeight > 1 ||
    Math.abs(gaugeWeight + temperatureWeight - 1) > 0.0001
  ) {
    issues.push(
      issue(
        "conditionsSuggest",
        "Run Timing gauge and water-temperature weights must each be from 0 through 1 and sum to 1.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !Number.isInteger(policy.minimumUsableYears) ||
    policy.minimumUsableYears < 5
  ) {
    issues.push(
      issue(
        "conditionsSuggest.minimumUsableYears",
        "Conditions Suggest requires at least five usable historical years.",
        "conditions_baseline_insufficient_years",
      ),
    );
  }
  if (
    !hasNumber(policy.minimumCoveragePercent) ||
    policy.minimumCoveragePercent < 0.5 ||
    policy.minimumCoveragePercent > 1
  ) {
    issues.push(
      issue(
        "conditionsSuggest.minimumCoveragePercent",
        "Conditions Suggest cumulative coverage must be from 0.5 through 1.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasNumber(policy.delayedPercentile) ||
    !hasNumber(policy.aheadPercentile) ||
    policy.delayedPercentile < 0 ||
    policy.aheadPercentile > 100 ||
    policy.delayedPercentile >= policy.aheadPercentile
  ) {
    issues.push(
      issue(
        "conditionsSuggest",
        "Conditions Suggest historical percentile boundaries are invalid.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasNumber(policy.coolEnoughPercentileCap) ||
    policy.coolEnoughPercentileCap < 50 ||
    policy.coolEnoughPercentileCap > 90
  ) {
    issues.push(
      issue(
        "conditionsSuggest.coolEnoughPercentileCap",
        "Conditions Suggest cool-enough plateau must be from the 50th through 90th percentile.",
        "config_invalid_value",
      ),
    );
  }
  if (
    !hasText(policy.temperatureSourceId) ||
    !run.waterTemperature?.sourcePriority.includes(policy.temperatureSourceId)
  ) {
    issues.push(
      issue(
        "conditionsSuggest.temperatureSourceId",
        "Conditions Suggest temperature source must be in the run's measured-water priority.",
        "config_source_reference_missing",
      ),
    );
  }
  if (
    river &&
    !river.waterTemperatureSources.some((source) =>
      source.sourceId === policy.temperatureSourceId
    )
  ) {
    issues.push(
      issue(
        "conditionsSuggest.temperatureSourceId",
        "Conditions Suggest temperature source does not exist on the river.",
        "config_source_reference_missing",
      ),
    );
  }
}

function validateAuditFields(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  if (!hasText(run.researchNotes) || !hasText(run.sourceNotes)) {
    issues.push(
      issue(
        "researchNotes",
        "Public runs require research notes and source notes.",
        "audit_notes_missing",
      ),
    );
  }
}

export function validateSpeciesBiologyProfile(
  profile: SpeciesBiologyProfile,
): RiverRunValidationIssue[] {
  const issues: RiverRunValidationIssue[] = [];
  if (
    !hasText(profile?.biologyProfileId) ||
    !includes(SPECIES, profile?.species) ||
    !hasText(profile?.commonName) ||
    !hasText(profile?.scientificName) ||
    !isValidRegion(profile?.region) ||
    !includes(MOVEMENT_ENGINES, profile?.movementEngineId) ||
    ![
      "spawning",
      "pre_spawn_overwintering",
      "post_spawn_winter_feeding",
    ].includes(
      profile?.migrationPurpose,
    ) ||
    typeof profile?.semelparous !== "boolean" ||
    !hasText(profile?.evidenceNotes) ||
    !hasText(profile?.sourceNotes)
  ) {
    issues.push(
      issue(
        "biologyProfile",
        "Species biology requires identity, taxonomy, region, engine, life-history, evidence, and source notes.",
        "config_invalid_value",
      ),
    );
  }
  const temperature = profile?.adultMigrationTemperature;
  if (
    !temperature ||
    !hasNumber(temperature.supportiveMinF) ||
    !hasNumber(temperature.supportiveMaxF) ||
    !hasNumber(temperature.tooWarmF) ||
    !hasNumber(temperature.migrationBarrierF) ||
    temperature.supportiveMinF < 32 ||
    temperature.migrationBarrierF > 85 ||
    !(temperature.supportiveMinF < temperature.supportiveMaxF &&
      temperature.supportiveMaxF < temperature.tooWarmF &&
      temperature.tooWarmF < temperature.migrationBarrierF)
  ) {
    issues.push(
      issue(
        "biologyProfile.adultMigrationTemperature",
        "Biology migration temperatures must progress from supportive minimum through migration barrier.",
        "config_invalid_value",
      ),
    );
  }
  if (
    temperature?.coldHoldingF != null &&
    (!hasNumber(temperature.coldHoldingF) ||
      temperature.coldHoldingF >= temperature.supportiveMinF)
  ) {
    issues.push(
      issue(
        "biologyProfile.adultMigrationTemperature.coldHoldingF",
        "A cold-holding threshold must be below the supportive migration minimum.",
        "config_invalid_value",
      ),
    );
  }
  if (
    temperature?.preferredMinF != null &&
    (!hasNumber(temperature.preferredMinF) ||
      temperature.preferredMinF < temperature.supportiveMinF ||
      temperature.preferredMinF > temperature.supportiveMaxF)
  ) {
    issues.push(
      issue(
        "biologyProfile.adultMigrationTemperature.preferredMinF",
        "A preferred migration minimum must sit inside the supportive range.",
        "config_invalid_value",
      ),
    );
  }
  const response = profile?.environmentalResponse;
  if (
    ![
      "supportive_within_fishable_bounds",
      "not_used_by_current_public_primitives",
    ].includes(response?.risingFlow ?? "") ||
    response?.precipitation !== "precursor_only" ||
    response?.strongSignalRequiresMeasuredGaugeResponse !== true ||
    response?.peakFloodIsAutomaticallyPositive !== false
  ) {
    issues.push(
      issue(
        "biologyProfile.environmentalResponse",
        "Fall biology must either keep the legacy rising-flow field bounded or explicitly exclude it from current public primitives; rain remains precursor-only and strong legacy movement signals require a measured gauge response.",
        "config_invalid_value",
      ),
    );
  }
  return issues;
}

function validatePublicAuditGate(
  run: RiverRunProfile,
  issues: RiverRunValidationIssue[],
): void {
  const auditGate = (run as RiverRunProfile & {
    publicAudit?: { isEnabled?: boolean };
  }).publicAudit;
  if (auditGate?.isEnabled !== true) {
    issues.push(
      issue(
        "publicAudit.isEnabled",
        "Public audit gate is disabled for this migration.",
        "audit_gate_disabled",
      ),
    );
  }
}

export function validateConfigurationRevision(
  revision: RiverRunConfigurationRevision,
): RiverRunValidationIssue[] {
  const issues: RiverRunValidationIssue[] = [];
  if (
    !hasText(revision.configKey) || !Number.isInteger(revision.revision) ||
    revision.revision < 1 || !hasText(revision.evidenceNotes)
  ) {
    issues.push(
      issue(
        "revision",
        "Configuration revisions need a key, positive revision number, and evidence notes.",
        "config_revision_invalid",
      ),
    );
  }
  if (
    revision.document?.schemaVersion !== "river-run-config-v1" ||
    !hasText(revision.document?.configVersion) ||
    !hasText(revision.document?.movementEngineVersion)
  ) {
    issues.push(
      issue(
        "document",
        "Configuration document version metadata is invalid.",
        "config_revision_invalid",
      ),
    );
    return issues;
  }
  issues.push(...validateRiverProfile(revision.document.river).issues);
  const biologyProfiles = revision.document.biologyProfiles ?? [];
  if (biologyProfiles.length === 0) {
    issues.push(
      issue(
        "document.biologyProfiles",
        "Configuration documents require shared species biology profiles.",
        "config_required_field_missing",
      ),
    );
  }
  const biologyById = new Map<string, SpeciesBiologyProfile>();
  for (const [index, profile] of biologyProfiles.entries()) {
    const profileIssues = validateSpeciesBiologyProfile(profile);
    issues.push(...profileIssues.map((item) => ({
      ...item,
      field: `biologyProfiles[${index}].${item.field}`,
    })));
    if (biologyById.has(profile.biologyProfileId)) {
      issues.push(
        issue(
          `biologyProfiles[${index}].biologyProfileId`,
          "Biology profile IDs must be unique within a configuration document.",
          "config_invalid_value",
        ),
      );
    }
    biologyById.set(profile.biologyProfileId, profile);
  }
  for (const run of revision.document.runs) {
    const runIssues = validateRunProfile(run, revision.document.river).issues;
    // Audit-gate failures are visibility decisions, not malformed
    // configuration. A published document may safely carry hidden runs while
    // already accepted runs remain visible.
    issues.push(
      ...runIssues.filter((item) => item.code !== "audit_gate_disabled"),
    );
    const biology = biologyById.get(run.biologyProfileId);
    if (!biology) {
      issues.push(
        issue(
          `runs.${run.runId}.biologyProfileId`,
          "Run references a biology profile that is not present in the document.",
          "config_source_reference_missing",
        ),
      );
      continue;
    }
    if (
      biology.species !== run.species ||
      biology.movementEngineId !== run.movementEngineId
    ) {
      issues.push(
        issue(
          `runs.${run.runId}.biologyProfileId`,
          "Run species and movement engine must match its shared biology profile.",
          "config_invalid_value",
        ),
      );
    }
    if (biology.region !== revision.document.river.region) {
      issues.push(
        issue(
          `runs.${run.runId}.biologyProfileId`,
          "Run biology region must match the configured river region.",
          "config_invalid_value",
        ),
      );
    }
    const acceptedPurposes = run.runType === "fall_entry"
      ? ["pre_spawn_overwintering"]
      : run.runType === "holding"
      ? ["pre_spawn_overwintering", "post_spawn_winter_feeding"]
      : ["spawning"];
    if (!acceptedPurposes.includes(biology.migrationPurpose)) {
      issues.push(
        issue(
          `runs.${run.runId}.biologyProfileId`,
          "Run type must match the migration purpose in its shared biology profile.",
          "config_invalid_value",
        ),
      );
    }
    const expectedTemperature = biology.adultMigrationTemperature;
    const configuredTemperature = run.push?.temperature;
    if (
      configuredTemperature && (
        configuredTemperature.supportiveMinF !==
          expectedTemperature.supportiveMinF ||
        configuredTemperature.supportiveMaxF !==
          expectedTemperature.supportiveMaxF ||
        configuredTemperature.tooWarmF !== expectedTemperature.tooWarmF ||
        configuredTemperature.migrationBarrierF !==
          expectedTemperature.migrationBarrierF ||
        configuredTemperature.coldHoldingF !==
          expectedTemperature.coldHoldingF ||
        configuredTemperature.preferredMinF !==
          expectedTemperature.preferredMinF
      )
    ) {
      issues.push(
        issue(
          `runs.${run.runId}.push.temperature`,
          "Run migration temperatures must match its shared biology profile.",
          "config_invalid_value",
        ),
      );
    }
  }
  return issues;
}

export function listVisibleRiverRuns(
  rivers: readonly RiverProfile[],
  runs: readonly RiverRunProfile[],
): VisibleRiverRunCatalog[] {
  const riverById = new Map(rivers.map((river) => [river.riverId, river]));
  const visibleRivers = new Map<USStateCode, VisibleRiverRunCatalog>();
  for (const river of rivers) {
    if (!validateRiverProfile(river).publicVisible) continue;
    const visibleRuns = runs
      .filter((run) => run.riverId === river.riverId)
      .filter((run) =>
        validateRunProfile(run, riverById.get(run.riverId)).publicVisible
      )
      .map((run) => ({
        runId: run.runId,
        displayName: run.displayName,
        species: run.species,
        season: run.season,
        supportStatus: river.supportStatus,
      }));
    if (visibleRuns.length === 0) continue;
    const placements = river.presentationContexts?.length
      ? river.presentationContexts
      : [{ state: river.state, displayName: river.displayName }];
    for (const placement of placements) {
      const stateEntry = visibleRivers.get(placement.state) ?? {
        state: placement.state,
        rivers: [],
      };
      stateEntry.rivers.push({
        riverId: river.riverId,
        displayName: placement.displayName ?? river.displayName,
        runs: visibleRuns,
      });
      visibleRivers.set(placement.state, stateEntry);
    }
  }
  return [...visibleRivers.values()];
}
