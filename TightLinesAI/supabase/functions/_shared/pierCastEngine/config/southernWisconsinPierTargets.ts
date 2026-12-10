import type { PierCastSpeciesId } from "../types.ts";
import type { AuditedPierTarget } from "./pierTargetAudit.ts";
import {
  getPierCastV3PairCalibration,
  getPierCastV3TemperatureCurve,
  type PierCastV3OpportunityMode,
} from "./v3Calibration.ts";

type SouthernWisconsinCity =
  | "sheboygan_wi"
  | "port_washington_wi"
  | "milwaukee_wi"
  | "racine_wi"
  | "kenosha_wi";

type Knots = ReadonlyArray<readonly [monthDay: string, availability: number]>;

function pierMode(
  cityId: SouthernWisconsinCity,
  speciesId: PierCastSpeciesId,
  modeId: string,
  fisheryStrength: number,
  knots: Knots,
  evidenceIds: readonly string[],
): PierCastV3OpportunityMode {
  const thermalCurveId = getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) throw new Error(`Missing Wisconsin pier thermal curve: ${speciesId}`);
  return {
    modeCalibrationId: `${cityId}__${speciesId}__${modeId}__wi_south_piers_v1`,
    modeId,
    modeName: modeId.replaceAll("_", " "),
    evidenceGrade: "B",
    fisheryStrength,
    availabilityKnots: knots.map(([monthDay, availability]) => ({ monthDay, availability })),
    thermalCurveId,
    fisheryEvidenceIds: evidenceIds,
    limitations: [
      "Season windows estimate open-water fish availability from public piers and harbor banks.",
      "Modeled surface water does not measure a discharge plume or the water at the lure.",
    ],
    promotionEligible: false,
  };
}

function coreTarget(
  cityId: SouthernWisconsinCity,
  speciesId: PierCastSpeciesId,
  tier: AuditedPierTarget["tier"],
  retainedModeIds: readonly string[],
  reviewedModes: readonly PierCastV3OpportunityMode[],
): AuditedPierTarget {
  const pair = getPierCastV3PairCalibration(cityId, speciesId);
  const retained = pair?.modes.filter((mode) => retainedModeIds.includes(mode.modeId));
  if (retained?.length !== retainedModeIds.length) {
    throw new Error(`Missing the reviewed base mode for ${cityId}/${speciesId}`);
  }
  return { speciesId, tier, modes: [...retained, ...reviewedModes], closedWindows: pair?.closedWindows };
}

function brownTrout(
  cityId: SouthernWisconsinCity,
  strength: number,
  knots: Knots,
  localEvidence: readonly string[],
): AuditedPierTarget {
  return coreTarget(cityId, "brown_trout", "primary", ["spring_nearshore"], [
    pierMode(cityId, "brown_trout", "cold_season_harbor", strength, knots, [
      "WI_DNR_FALL_SHORE",
      "WI_DNR_WINTER_HARBORS",
      "WI_DNR_COUNTY_PIER",
      ...localEvidence,
    ]),
  ]);
}

function lakeTrout(
  cityId: SouthernWisconsinCity,
  springStrength: number,
  springKnots: Knots,
  fallStrength: number,
  fallAndWinterKnots: Knots,
  localEvidence: readonly string[],
): AuditedPierTarget {
  const evidence = ["WI_LAKERS_CREEL_2025", "WI_LAKERS_DNR_SHORE", ...localEvidence];
  return {
    speciesId: "lake_trout",
    tier: "secondary",
    modes: [
      pierMode(cityId, "lake_trout", "spring_pier", springStrength, springKnots, evidence),
      pierMode(cityId, "lake_trout", "fall_winter_pier", fallStrength, fallAndWinterKnots, evidence),
    ],
  };
}

function coho(
  cityId: SouthernWisconsinCity,
  fallStrength: number,
  knots: Knots,
): AuditedPierTarget {
  return coreTarget(cityId, "coho_salmon", "primary", [
    "spring_nearshore",
    "summer_coldwater_access",
  ], [
    pierMode(cityId, "coho_salmon", "fall_harbor_staging", fallStrength, knots, [
      "WI_DNR_FALL_SHORE",
      "WI_DNR_CLOSE_TO_HOME",
      "WI_DNR_COUNTY_PIER",
    ]),
  ]);
}

function chinook(
  cityId: SouthernWisconsinCity,
  fallStrength: number,
  knots: Knots,
  summerStrength?: number,
): AuditedPierTarget {
  const sources = ["WI_DNR_FALL_SHORE", "WI_DNR_CLOSE_TO_HOME", "WI_DNR_COUNTY_PIER"];
  const localSources = cityId === "port_washington_wi" || cityId === "kenosha_wi"
    ? [...sources, "WI_PIER_CHINOOK_FALL_2025"]
    : sources;
  const fall = pierMode(cityId, "chinook_salmon", "fall_harbor_staging", fallStrength, knots, localSources);
  // South of Ozaukee, summer catches at the wall depend on cold water reaching shore.
  if (summerStrength === undefined) {
    return coreTarget(cityId, "chinook_salmon", "primary", ["summer_coldwater_access"], [fall]);
  }
  return coreTarget(cityId, "chinook_salmon", "primary", [], [
    pierMode(cityId, "chinook_salmon", "summer_coldwater_access", summerStrength, [
      ["06-20", 0], ["07-08", 0.38], ["08-05", 1], ["08-20", 0.57], ["09-01", 0],
    ], [...sources, "WI_DNR_OPEN_WATER_2024"]),
    fall,
  ]);
}

function steelhead(
  cityId: SouthernWisconsinCity,
  tier: AuditedPierTarget["tier"],
  fallStrength: number,
  knots: Knots,
): AuditedPierTarget {
  return coreTarget(cityId, "steelhead", tier, [
    "winter_spring_thermal_front",
    "summer_thermal_break_or_upwelling",
  ], [
    pierMode(cityId, "steelhead", "fall_harbor_staging", fallStrength, knots, [
      "WI_DNR_FALL_SHORE",
      "WI_DNR_CLOSE_TO_HOME",
      "WI_DNR_COUNTY_PIER",
    ]),
  ]);
}

function perch(
  cityId: "racine_wi" | "kenosha_wi",
  tier: AuditedPierTarget["tier"],
  strength: number,
  summerKnots: Knots,
): AuditedPierTarget {
  const sources = ["WI_DNR_JULY_2024", "WI_DNR_LATE_JULY_2024", "WI_DNR_AUGUST_2024"];
  const summer = pierMode(cityId, "yellow_perch", "summer_harbor_schooling", strength, summerKnots, sources);
  const modes = cityId === "kenosha_wi" ? [
    pierMode(cityId, "yellow_perch", "spring_south_pier", 4.1, [
      ["03-25", 0], ["04-08", 0.48], ["04-24", 1], ["05-01", 0],
    ], ["WI_KENOSHA_SOUTH_PIER"]),
    summer,
  ] : [summer];
  return {
    speciesId: "yellow_perch",
    tier,
    modes,
    closedWindows: [{
      startMonthDay: "05-01",
      endMonthDay: "06-15",
      reasonCode: "species_regulation_closed",
      evidenceIds: ["WI_NR20_20", "WI_DNR_LAKE_MICHIGAN_REGS", "WI_DNR_PERCH_CLOSURE_HISTORY"],
    }],
  };
}

const targetsByCity: Readonly<Record<SouthernWisconsinCity, readonly AuditedPierTarget[]>> = {
  sheboygan_wi: [
    brownTrout("sheboygan_wi", 6.1, [
      ["08-10", 0], ["09-01", 0.36], ["10-05", 0.73], ["10-24", 0.63],
      ["11-16", 0.58], ["12-15", 0.61], ["01-15", 0.62], ["02-22", 0.44],
      ["03-25", 0],
    ], ["WI_SHEBOYGAN_OCT_2020", "WI_DNR_SHORE_APRIL_2011"]),
    coho("sheboygan_wi", 7.4, [
      ["08-18", 0], ["09-12", 0.46], ["10-06", 1], ["10-27", 0.73],
      ["11-13", 0.31], ["12-03", 0],
    ]),
    chinook("sheboygan_wi", 9.4, [
      ["07-28", 0], ["08-16", 0.49], ["09-09", 1], ["09-28", 0.80],
      ["10-15", 0.49], ["11-01", 0.25], ["11-27", 0],
    ]),
    steelhead("sheboygan_wi", "primary", 6.7, [
      ["08-27", 0], ["09-17", 0.46], ["10-07", 1], ["10-28", 0.73],
      ["11-22", 0.28], ["12-16", 0],
    ]),
    lakeTrout("sheboygan_wi", 4.3, [
      ["02-24", 0], ["03-23", 0.46], ["04-26", 1], ["05-14", 0.81], ["06-07", 0.37], ["06-25", 0],
    ], 4.0, [
      ["01-15", 0.49], ["02-12", 0.39], ["02-28", 0.34], ["03-22", 0],
      ["09-30", 0], ["10-21", 0.65], ["11-09", 1], ["12-01", 0.70], ["12-21", 0.58],
    ], ["WI_LAKERS_SHEBOYGAN_PIER", "WI_LAKERS_ACCESS"]),
    {
      speciesId: "burbot",
      tier: "secondary",
      modes: [pierMode("sheboygan_wi", "burbot", "late_fall_north_pier", 3.8, [
        ["10-05", 0], ["10-22", 0.56], ["11-08", 1], ["11-26", 0.68],
        ["12-16", 0.32], ["01-14", 0],
      ], ["WI_SHEBOYGAN_BURBOT_PIER", "WI_BURBOT_2023", "WI_DNR_SHEBOYGAN_BURBOT_RECORD"])],
    },
    {
      speciesId: "lake_whitefish",
      tier: "secondary",
      modes: [pierMode("sheboygan_wi", "lake_whitefish", "spring_outer_piers", 3.8, [
        ["04-02", 0], ["04-28", 0.53], ["05-29", 1], ["06-17", 0.79],
        ["07-03", 0.36], ["07-22", 0],
      ], ["WI_SHEBOYGAN_USACE_PIER_FISHERY", "WI_SHEBOYGAN_WHITEFISH_2017", "WI_SHEBOYGAN_WHITEFISH_2018"])],
    },
  ],
  port_washington_wi: [
    brownTrout("port_washington_wi", 8.0, [
      ["08-18", 0], ["09-18", 0.24], ["10-18", 0.55], ["11-12", 0.79],
      ["12-10", 1], ["01-10", 1], ["01-26", 0.89], ["02-17", 0.68],
      ["03-15", 0.41], ["04-05", 0],
    ], [
      "WI_PORT_WASHINGTON_DEC_2020",
      "WI_PORT_WASHINGTON_DEC_2025",
      "WI_PORT_WASHINGTON_JAN_2014",
      "WI_PORT_WASHINGTON_HARBOR_APRIL_2026",
      "WI_DNR_SHORE_APRIL_2011",
    ]),
    coho("port_washington_wi", 7.4, [
      ["08-18", 0], ["09-15", 0.50], ["10-07", 1], ["10-28", 0.74],
      ["11-18", 0.34], ["12-09", 0],
    ]),
    chinook("port_washington_wi", 8.6, [
      ["07-25", 0], ["08-16", 0.53], ["09-10", 1], ["09-30", 0.83],
      ["10-18", 0.50], ["11-04", 0.24], ["11-29", 0],
    ]),
    steelhead("port_washington_wi", "primary", 5.9, [
      ["08-25", 0], ["09-16", 0.43], ["10-10", 1], ["11-10", 0.76],
      ["12-06", 0.63], ["01-07", 0.51], ["02-01", 0],
    ]),
    lakeTrout("port_washington_wi", 4.4, [
      ["02-16", 0], ["03-19", 0.60], ["04-21", 1], ["05-11", 0.79], ["06-03", 0.32], ["06-24", 0],
    ], 4.2, [
      ["01-13", 0.58], ["02-10", 0.48], ["02-28", 0.38], ["03-23", 0],
      ["09-27", 0], ["10-19", 0.61], ["11-10", 1], ["12-01", 0.72], ["12-21", 0.64],
    ], ["WI_LAKERS_PORT_WASHINGTON_BREAKWATERS", "WI_LAKERS_ACCESS"]),
    {
      speciesId: "burbot",
      tier: "secondary",
      modes: [pierMode("port_washington_wi", "burbot", "late_fall_harbor_bottom", 3.9, [
        ["10-18", 0], ["11-08", 0.50], ["11-29", 1], ["12-19", 0.83],
        ["01-07", 0.44], ["02-07", 0],
      ], ["WI_PORT_WASHINGTON_DEC_2020", "WI_PORT_WASHINGTON_NOV_2021", "WI_DNR_OZAUKEE_BURBOT_RECORD"])],
    },
  ],
  milwaukee_wi: [
    brownTrout("milwaukee_wi", 7.1, [
      ["08-25", 0], ["09-23", 0.27], ["10-26", 0.51], ["11-19", 0.62],
      ["12-05", 0.71], ["01-08", 0.70], ["02-20", 0.55], ["03-31", 0],
    ], ["WI_DNR_SHORE_MAY_2025", "WI_DNR_MCKINLEY_JUNE_2025", "WI_MKE_RACINE_DEC_2026"]),
    coho("milwaukee_wi", 7.3, [
      ["08-15", 0], ["09-15", 0.54], ["10-10", 1], ["10-30", 0.77],
      ["11-18", 0.39], ["12-13", 0],
    ]),
    chinook("milwaukee_wi", 7.8, [
      ["08-01", 0], ["08-24", 0.51], ["09-14", 1], ["09-30", 0.78],
      ["10-16", 0.40], ["11-04", 0.11], ["11-18", 0],
    ], 5.8),
    steelhead("milwaukee_wi", "secondary", 4.7, [
      ["08-26", 0], ["09-14", 0.49], ["10-03", 1], ["10-28", 0.70],
      ["11-19", 0.32], ["12-16", 0],
    ]),
    lakeTrout("milwaukee_wi", 4.3, [
      ["02-17", 0], ["03-17", 0.58], ["04-15", 1], ["05-09", 0.78], ["06-01", 0.35], ["06-21", 0],
    ], 4.8, [
      ["01-12", 0.59], ["02-11", 0.50], ["02-28", 0.41], ["03-22", 0],
      ["09-29", 0], ["10-24", 0.62], ["11-16", 1], ["12-01", 0.73], ["12-22", 0.66],
    ], ["WI_LAKERS_MILWAUKEE_JAN_2024", "WI_LAKERS_ACCESS"]),
  ],
  racine_wi: [
    brownTrout("racine_wi", 6.9, [
      ["08-21", 0], ["09-21", 0.27], ["10-26", 0.51], ["11-14", 0.61],
      ["12-04", 0.68], ["12-24", 0.64], ["01-23", 0.53],
      ["02-20", 0.40], ["03-27", 0],
    ], [
      "WI_DNR_SHORE_MAY_2025",
      "WI_RACINE_KENOSHA_SPRING_SHORE",
      "WI_MKE_RACINE_DEC_2026",
      "WI_SHORE_HARBOR_DEC",
    ]),
    coho("racine_wi", 8.2, [
      ["08-16", 0], ["09-15", 0.47], ["10-14", 1], ["11-02", 0.79],
      ["11-20", 0.36], ["12-12", 0],
    ]),
    chinook("racine_wi", 8.1, [
      ["08-01", 0], ["08-24", 0.50], ["09-16", 1], ["10-01", 0.76],
      ["10-16", 0.43], ["11-04", 0.10], ["11-20", 0],
    ], 6.1),
    steelhead("racine_wi", "primary", 4.9, [
      ["08-26", 0], ["09-16", 0.55], ["10-07", 1], ["10-31", 0.67],
      ["11-22", 0.34], ["12-19", 0],
    ]),
    perch("racine_wi", "secondary", 4.8, [
      ["06-15", 0], ["06-28", 0.43], ["07-23", 1], ["08-14", 0.82],
      ["09-06", 0.40], ["10-01", 0],
    ]),
    lakeTrout("racine_wi", 4.3, [
      ["02-20", 0], ["03-20", 0.55], ["04-18", 1], ["05-10", 0.76], ["06-02", 0.32], ["06-20", 0],
    ], 4.0, [
      ["01-12", 0.48], ["02-10", 0.42], ["02-28", 0.35], ["03-20", 0],
      ["09-27", 0], ["10-17", 0.59], ["11-08", 1], ["12-01", 0.68], ["12-20", 0.58],
    ], ["WI_LAKERS_RACINE_SHORE_CREEL", "WI_LAKERS_ACCESS"]),
  ],
  kenosha_wi: [
    brownTrout("kenosha_wi", 6.2, [
      ["08-25", 0], ["09-22", 0.27], ["10-22", 0.72], ["11-10", 0.74],
      ["11-24", 0.67], ["12-09", 0.59], ["01-10", 0.48],
      ["02-15", 0.33], ["03-25", 0],
    ], [
      "WI_KENOSHA_SOUTH_PIER",
      "WI_KENOSHA_SHORE_2025",
      "WI_BURBOT_2023",
      "WI_RACINE_KENOSHA_SPRING_SHORE",
    ]),
    coho("kenosha_wi", 6.9, [
      ["08-17", 0], ["09-15", 0.44], ["10-12", 1], ["11-01", 0.73],
      ["11-18", 0.33], ["12-09", 0],
    ]),
    chinook("kenosha_wi", 7.4, [
      ["08-01", 0], ["08-24", 0.53], ["09-16", 1], ["10-01", 0.76],
      ["10-17", 0.42], ["11-04", 0.12], ["11-22", 0],
    ], 5.8),
    steelhead("kenosha_wi", "secondary", 4.5, [
      ["08-27", 0], ["09-15", 0.43], ["10-07", 1], ["11-01", 0.69],
      ["11-23", 0.36], ["12-18", 0],
    ]),
    perch("kenosha_wi", "primary", 5.4, [
      ["06-15", 0], ["06-25", 0.48], ["07-19", 1], ["08-13", 0.83],
      ["09-04", 0.39], ["09-30", 0],
    ]),
  ],
};

export function getSouthernWisconsinPierTargets(cityId: string): readonly AuditedPierTarget[] | null {
  return Object.hasOwn(targetsByCity, cityId) ? targetsByCity[cityId as SouthernWisconsinCity] : null;
}
