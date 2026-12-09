import type { PierCastCityId, PierCastSpeciesId } from "../types.ts";
import type { PierCastStructureRead } from "../../../../../lib/pierCastContracts.ts";
import {
  getPierCastV3PairCalibration,
  getPierCastV3TemperatureCurve,
  type PierCastV3OpportunityMode,
  type PierCastV3PairCalibration,
} from "./v3Calibration.ts";

export const PIER_CAST_TARGET_AUDIT = "lake-huron-piers-v1";

type Target = {
  speciesId: PierCastSpeciesId;
  tier: "primary" | "secondary";
  modes?: readonly PierCastV3OpportunityMode[];
  closedWindows?: PierCastV3PairCalibration["closedWindows"];
  riverName?: string;
};

const alpenaLamarrePlatform: PierCastStructureRead = {
  structureId: "alpena_lamarre_park_fishing_platform",
  displayName: "LaMarre Park fishing platform (Thunder Bay River)",
  municipality: "Alpena",
  disposition: "candidate",
  accessStatus: "open_by_published_rules",
  accessRoute: {
    displayName: "LaMarre Park at Eighth Avenue and River Street",
    streetAddress: "Eighth Avenue at River Street, Alpena, MI 49707",
    latitude: 45.070377,
    longitude: -83.438325,
    coordinateSource:
      "RecPlanet park listing; approach verified in the City of Alpena Recreation Plan",
  },
  accessEvidence: [{
    evidenceId: "LH_ALPENA_LAMARRE_PLATFORM",
    authority: "City of Alpena",
    title: "LaMarre Park fishing platform and approach",
    url:
      "https://cms3.revize.com/revize/alpenami/departments/planning/2021-2025%20City%20of%20Alpena%20Recreation%20Plan%20FIN.pdf#page=115",
    reviewedAt: "2026-12-09",
  }],
  liveAccessStatus: "not_live_checked",
  limitation:
    "Covers the public platform below Ninth Street Dam. The city's modeled harbor water temperature does not cover the river.",
};

function mode(
  cityId: PierCastCityId,
  speciesId: PierCastSpeciesId,
  modeId: string,
  fisheryStrength: number,
  knots: ReadonlyArray<readonly [string, number]>,
  evidenceIds: readonly string[],
): PierCastV3OpportunityMode {
  const previous = getPierCastV3PairCalibration(cityId, speciesId);
  const thermalCurveId = previous?.modes[0]?.thermalCurveId ??
    getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) {
    throw new Error(`Missing PierCast thermal profile for ${speciesId}`);
  }
  return {
    modeCalibrationId:
      `${cityId}__${speciesId}__${modeId}__lake_huron_piers_v1`,
    modeId,
    modeName: modeId.replaceAll("_", " "),
    evidenceGrade: "B",
    fisheryStrength,
    availabilityKnots: knots.map(([monthDay, availability]) => ({
      monthDay,
      availability,
    })),
    thermalCurveId,
    fisheryEvidenceIds: evidenceIds,
    limitations: ["Annual timing is estimated from open-water shore evidence."],
    promotionEligible: false,
  };
}

function target(
  speciesId: PierCastSpeciesId,
  tier: Target["tier"],
  modes?: Target["modes"],
  closedWindows?: Target["closedWindows"],
): Target {
  return { speciesId, tier, modes, closedWindows };
}

const targetsByCity: Readonly<
  Partial<Record<PierCastCityId, readonly Target[]>>
> = {
  lexington_mi: [
    target("atlantic_salmon", "primary", [
      mode("lexington_mi", "atlantic_salmon", "spring_harbor", 6.0, [
        ["03-08", 0],
        ["03-25", 0.46],
        ["04-20", 1],
        ["05-09", 0.65],
        ["05-26", 0.23],
        ["06-17", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_2022_04_20"]),
      mode("lexington_mi", "atlantic_salmon", "fall_harbor", 8.0, [
        ["08-25", 0],
        ["09-13", 0.43],
        ["10-20", 1],
        ["11-12", 0.84],
        ["11-29", 0.55],
        ["12-14", 0.22],
        ["01-08", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_LEX_OCT_2025"]),
    ]),
    target("steelhead", "primary", [
      mode("lexington_mi", "steelhead", "spring_harbor", 8.8, [
        ["02-24", 0],
        ["03-19", 0.35],
        ["04-25", 1],
        ["05-16", 0.81],
        ["06-03", 0.36],
        ["06-24", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_2022_04_20"]),
      mode("lexington_mi", "steelhead", "fall_harbor", 8.0, [
        ["09-01", 0],
        ["09-24", 0.49],
        ["10-22", 1],
        ["11-11", 0.82],
        ["11-23", 0.63],
        ["12-14", 0.27],
        ["01-15", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_LEX_OCT_2025"]),
    ]),
    target("yellow_perch", "primary", [
      mode("lexington_mi", "yellow_perch", "spring_harbor_schooling", 7.4, [
        ["03-17", 0],
        ["04-04", 0.51],
        ["04-27", 1],
        ["05-20", 0.83],
        ["06-15", 0.48],
        ["07-08", 0.19],
        ["08-19", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
      mode("lexington_mi", "yellow_perch", "fall_harbor_schooling", 8.5, [
        ["08-10", 0],
        ["09-10", 0.46],
        ["10-21", 1],
        ["11-08", 0.83],
        ["11-24", 0.53],
        ["12-16", 0.17],
        ["01-05", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("northern_pike", "secondary"),
    target("smallmouth_bass", "secondary"),
    target("walleye", "secondary"),
    target("brown_trout", "secondary", [
      mode("lexington_mi", "brown_trout", "spring_harbor", 3.5, [
        ["03-21", 0],
        ["04-09", 0.67],
        ["04-22", 1],
        ["05-14", 0.56],
        ["06-16", 0],
      ], ["MI_CREEL_DASHBOARD"]),
      mode("lexington_mi", "brown_trout", "fall_harbor", 3.7, [
        ["09-03", 0],
        ["09-26", 0.66],
        ["10-16", 1],
        ["11-05", 0.63],
        ["11-28", 0.21],
        ["12-19", 0],
      ], ["MI_CREEL_DASHBOARD"]),
    ]),
    target("coho_salmon", "secondary", [
      mode("lexington_mi", "coho_salmon", "spring_harbor", 3.9, [
        ["03-20", 0],
        ["04-05", 0.50],
        ["04-19", 1],
        ["05-03", 0.62],
        ["05-21", 0.16],
        ["06-13", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_THUMB_APR_2026", "LH_LEX_JUN_2018"]),
      mode("lexington_mi", "coho_salmon", "fall_harbor", 3.5, [
        ["09-12", 0],
        ["09-30", 0.42],
        ["10-14", 1],
        ["10-24", 0.60],
        ["11-14", 0.16],
        ["12-06", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_LEX_OCT_2025"]),
    ]),
  ],
  caseville_mi: [
    target("lake_trout", "primary", [
      mode("caseville_mi", "lake_trout", "winter_pier", 6.8, [
        ["10-20", 0],
        ["11-15", 0.38],
        ["12-05", 0.95],
        ["12-16", 1],
        ["12-27", 0.83],
        ["01-08", 0.56],
        ["01-29", 0.18],
        ["02-25", 0],
      ], ["LH_DNR_BETTER_WATERS", "LH_CASEVILLE_DEC_PIER", "LH_CASEVILLE_DAS"]),
      mode("caseville_mi", "lake_trout", "spring_pier", 5.1, [
        ["03-13", 0],
        ["04-01", 0.42],
        ["04-24", 1],
        ["05-06", 0.81],
        ["05-21", 0.37],
        ["06-06", 0],
      ], ["LH_CASEVILLE_APR_2022", "MI_ROADMAP_LH", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("burbot", "primary", [
      mode("caseville_mi", "burbot", "cold_season_night", 6.7, [
        ["10-10", 0],
        ["10-25", 0.27],
        ["11-08", 0.55],
        ["11-22", 0.91],
        ["12-12", 1],
        ["01-15", 0.88],
        ["02-08", 0.65],
        ["03-03", 0.22],
        ["03-27", 0],
      ], [
        "LH_DNR_BETTER_WATERS",
        "LH_CASEVILLE_BURBOT_PIER",
        "LH_CASEVILLE_BURBOT_FALL",
        "LH_MI_BURBOT_ORDER",
      ]),
    ]),
    target("walleye", "primary", [
      mode("caseville_mi", "walleye", "warm_season_pier", 6.2, [
        ["04-05", 0],
        ["05-03", 0.36],
        ["06-02", 0.76],
        ["07-11", 1],
        ["08-17", 0.80],
        ["09-14", 0.48],
        ["10-20", 0.15],
        ["11-24", 0],
      ], ["LH_DNR_BETTER_WATERS", "MI_ROADMAP_LH", "LH_CASEVILLE_PIER_REVIEW"]),
    ]),
    target("smallmouth_bass", "secondary"),
  ],
  port_sanilac_mi: [
    target("coho_salmon", "primary", [
      mode("port_sanilac_mi", "coho_salmon", "spring_breakwall", 6.4, [
        ["03-08", 0],
        ["03-29", 0.57],
        ["04-18", 1],
        ["05-05", 0.77],
        ["05-26", 0.29],
        ["06-18", 0],
      ], ["LH_DNR_BETTER_WATERS", "LH_SANILAC_APR_2015", "LH_THUMB_APR_2026"]),
      mode("port_sanilac_mi", "coho_salmon", "fall_breakwall", 5.8, [
        ["09-10", 0],
        ["09-27", 0.66],
        ["10-08", 1],
        ["10-24", 0.68],
        ["11-16", 0.14],
        ["12-05", 0],
      ], ["LH_THUMB_SEP_2026", "LH_LEX_OCT_2025"]),
    ]),
    target("walleye", "primary"),
    target("steelhead", "primary", [
      mode("port_sanilac_mi", "steelhead", "spring_breakwall", 4.5, [
        ["03-10", 0],
        ["04-01", 0.61],
        ["04-17", 1],
        ["05-03", 0.73],
        ["05-25", 0.20],
        ["06-18", 0],
      ], [
        "LH_DNR_BETTER_WATERS",
        "LH_SANILAC_APR_2015",
        "LH_DNR_2022_04_20",
        "MI_CREEL_DASHBOARD",
      ]),
      mode("port_sanilac_mi", "steelhead", "fall_breakwall", 4.3, [
        ["09-14", 0],
        ["09-30", 0.65],
        ["10-17", 1],
        ["11-09", 0.65],
        ["12-02", 0.17],
        ["12-21", 0],
      ], ["LH_THUMB_SEP_2026", "MI_CREEL_DASHBOARD"]),
    ]),
    target("atlantic_salmon", "primary", [
      mode("port_sanilac_mi", "atlantic_salmon", "spring_breakwall", 5.2, [
        ["03-23", 0],
        ["04-20", 0.44],
        ["05-21", 1],
        ["06-12", 0.75],
        ["07-03", 0.32],
        ["07-30", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_SANILAC_MAY_2024"]),
      mode("port_sanilac_mi", "atlantic_salmon", "fall_breakwall", 3.6, [
        ["09-07", 0],
        ["09-29", 0.43],
        ["10-25", 1],
        ["11-12", 0.69],
        ["11-30", 0.20],
        ["12-18", 0],
      ], ["MI_CREEL_DASHBOARD"]),
    ]),
    target("brown_trout", "secondary", [
      mode("port_sanilac_mi", "brown_trout", "spring_breakwall", 3.6, [
        ["03-16", 0],
        ["04-04", 0.57],
        ["04-24", 1],
        ["05-17", 0.63],
        ["06-13", 0.23],
        ["07-03", 0],
      ], ["MI_CREEL_DASHBOARD"]),
      mode("port_sanilac_mi", "brown_trout", "fall_breakwall", 3.8, [
        ["08-27", 0],
        ["09-22", 0.55],
        ["10-13", 1],
        ["11-03", 0.57],
        ["11-28", 0.16],
        ["12-14", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_SANILAC_BROWN_AUG_2013"]),
    ]),
    target("chinook_salmon", "secondary", [
      mode("port_sanilac_mi", "chinook_salmon", "fall_breakwall", 3.8, [
        ["08-16", 0],
        ["09-06", 0.43],
        ["10-01", 1],
        ["10-27", 0.75],
        ["11-13", 0.28],
        ["12-02", 0],
      ], ["MI_CREEL_DASHBOARD"]),
    ]),
    target("lake_trout", "secondary", [
      mode("port_sanilac_mi", "lake_trout", "fall_breakwall", 3.5, [
        ["09-17", 0],
        ["10-03", 0.53],
        ["10-23", 1],
        ["11-10", 0.72],
        ["12-01", 0.22],
        ["12-21", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("white_bass", "secondary", [
      mode("port_sanilac_mi", "white_bass", "summer_breakwall", 3.9, [
        ["05-05", 0],
        ["05-27", 0.54],
        ["06-24", 1],
        ["07-22", 0.82],
        ["08-24", 0.52],
        ["09-19", 0.17],
        ["10-11", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_SANILAC_WHITE_BASS_2015", "MI_ROADMAP_LH"]),
    ]),
    target("northern_pike", "secondary"),
    target("smallmouth_bass", "secondary"),
    target("yellow_perch", "secondary"),
  ],
  harbor_beach_mi: [
    target("coho_salmon", "primary", [
      mode("harbor_beach_mi", "coho_salmon", "spring_pier", 5.8, [
        ["03-14", 0],
        ["04-04", 0.49],
        ["04-23", 1],
        ["05-11", 0.72],
        ["05-28", 0.24],
        ["06-17", 0],
      ], ["LH_DNR_2022_04_20", "LH_DNR_BETTER_WATERS"]),
      mode("harbor_beach_mi", "coho_salmon", "fall_pier", 5.8, [
        ["09-06", 0],
        ["09-22", 0.57],
        ["10-06", 1],
        ["10-19", 0.88],
        ["11-05", 0.42],
        ["11-22", 0],
      ], ["LH_THUMB_SEP_2026", "LH_LEX_OCT_2025", "LH_DNR_2024_10_09"]),
    ]),
    target("walleye", "primary", [
      mode("harbor_beach_mi", "walleye", "late_spring_breakwall", 5.7, [
        ["04-08", 0],
        ["04-29", 0.42],
        ["05-24", 1],
        ["06-15", 0.79],
        ["07-12", 0.27],
        ["08-02", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
      mode("harbor_beach_mi", "walleye", "late_summer_fall_breakwall", 5.8, [
        ["06-18", 0],
        ["07-22", 0.46],
        ["08-23", 0.86],
        ["09-13", 0.85],
        ["10-09", 1],
        ["10-26", 0.47],
        ["11-26", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_AUG_2026", "LH_THUMB_OCT_2018"]),
    ]),
    target("smallmouth_bass", "primary", [
      mode("harbor_beach_mi", "smallmouth_bass", "summer_breakwall", 5.9, [
        ["04-20", 0],
        ["05-12", 0.49],
        ["06-06", 0.86],
        ["07-10", 1],
        ["08-18", 0.78],
        ["09-25", 0.34],
        ["11-03", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_JUN_2022", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("lake_trout", "secondary", [
      mode("harbor_beach_mi", "lake_trout", "spring_nearshore", 3.6, [
        ["03-21", 0],
        ["04-07", 0.50],
        ["04-27", 1],
        ["05-13", 0.77],
        ["06-04", 0.23],
        ["06-25", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_2022_04_20", "MI_ROADMAP_LH"]),
    ]),
    target("steelhead", "secondary", [
      mode("harbor_beach_mi", "steelhead", "spring_pier", 3.9, [
        ["03-20", 0],
        ["04-15", 0.76],
        ["05-16", 1],
        ["06-07", 0.76],
        ["06-22", 0.39],
        ["07-15", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_APR_2014", "LH_HB_MAY_2026"]),
    ]),
    target("brown_trout", "secondary", [
      mode("harbor_beach_mi", "brown_trout", "spring_pier", 3.6, [
        ["03-22", 0],
        ["04-07", 0.54],
        ["04-20", 1],
        ["05-09", 0.75],
        ["06-09", 0.45],
        ["07-08", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_APR_2014"]),
    ]),
    target("yellow_perch", "secondary", [
      mode("harbor_beach_mi", "yellow_perch", "spring_early_summer_pier", 3.5, [
        ["03-22", 0],
        ["04-15", 0.77],
        ["05-26", 1],
        ["06-24", 0.81],
        ["07-25", 0.38],
        ["08-24", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_SEP_2015"]),
    ]),
    target("freshwater_drum", "secondary", [
      mode("harbor_beach_mi", "freshwater_drum", "summer_pier", 3.8, [
        ["04-26", 0],
        ["05-20", 0.56],
        ["06-18", 1],
        ["07-31", 0.85],
        ["08-24", 0.53],
        ["09-26", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HB_MAY_2026"]),
    ]),
    target("northern_pike", "secondary"),
  ],
  tawas_city_mi: [
    target("smallmouth_bass", "primary"),
    target("freshwater_drum", "secondary", [
      mode("tawas_city_mi", "freshwater_drum", "summer_river_mouth", 4.6, [
        ["05-04", 0],
        ["05-26", 0.48],
        ["06-26", 1],
        ["07-20", 0.85],
        ["08-19", 0.52],
        ["09-20", 0.16],
        ["10-12", 0],
      ], [
        "LH_TAWAS_DRUM_JUN_2022",
        "LH_TAWAS_DRUM_JUN_2024",
        "LH_TAWAS_DRUM_JUL_2020",
      ]),
    ]),
    target("largemouth_bass", "secondary", [
      mode("tawas_city_mi", "largemouth_bass", "summer_river_mouth", 3.8, [
        ["05-08", 0],
        ["05-29", 0.45],
        ["07-08", 1],
        ["08-14", 0.8],
        ["09-16", 0.26],
        ["10-10", 0],
      ], ["LH_TAWAS_DRUM_JUN_2022", "LH_TAWAS_GATEWAY_JUL_2019"]),
    ]),
    target("walleye", "primary", [
      mode("tawas_city_mi", "walleye", "spring_river_mouth", 5.2, [
        ["03-19", 0],
        ["04-07", 0.49],
        ["04-26", 1],
        ["05-20", 0.73],
        ["06-23", 0.37],
        ["08-05", 0],
      ], ["LH_TAWAS_GATEWAY_APR_2022", "LH_TAWAS_GATEWAY_MAY_2021"]),
      mode("tawas_city_mi", "walleye", "fall_river_mouth", 5.5, [
        ["08-15", 0],
        ["09-24", 0.47],
        ["10-23", 1],
        ["11-05", 0.69],
        ["11-27", 0.17],
        ["12-13", 0],
      ], ["LH_TAWAS_GATEWAY_OCT_2020", "LH_TAWAS_OCT_2024"]),
    ]),
    target("yellow_perch", "secondary", [
      mode("tawas_city_mi", "yellow_perch", "spring_river_mouth", 3.7, [
        ["03-25", 0],
        ["04-11", 0.40],
        ["04-25", 1],
        ["05-09", 0.72],
        ["06-05", 0.19],
        ["06-28", 0],
      ], ["LH_TAWAS_GATEWAY_MAY_2021", "LH_TAWAS_GATEWAY_APR_2021"]),
      mode("tawas_city_mi", "yellow_perch", "fall_river_mouth", 3.7, [
        ["08-25", 0],
        ["09-10", 0.50],
        ["09-25", 1],
        ["10-15", 0.71],
        ["11-03", 0.16],
        ["11-23", 0],
      ], ["LH_TAWAS_GATEWAY_SEP_2024"]),
    ]),
    target("northern_pike", "secondary", [
      mode("tawas_city_mi", "northern_pike", "spring_shore", 5.2, [
        ["03-27", 0],
        ["04-14", 0.48],
        ["05-11", 1],
        ["06-07", 0.73],
        ["07-15", 0.31],
        ["08-31", 0],
      ], ["LH_TAWAS_GATEWAY_APR_2022", "LH_TAWAS_GATEWAY_JUN_2022"]),
    ]),
  ],
  oscoda_mi: [
    target("atlantic_salmon", "primary", [
      mode("oscoda_mi", "atlantic_salmon", "spring_pier", 8.4, [
        ["03-01", 0],
        ["03-25", 0.65],
        ["04-22", 1],
        ["05-12", 0.75],
        ["06-07", 0.29],
        ["07-01", 0],
      ], ["LH_OSCODA_APR_2017", "LH_OSCODA_PIER_REVIEW"]),
      mode("oscoda_mi", "atlantic_salmon", "fall_pier", 5.9, [
        ["09-13", 0],
        ["10-01", 0.43],
        ["10-21", 1],
        ["11-04", 0.73],
        ["11-24", 0.20],
        ["12-18", 0],
      ], ["LH_OSCODA_OCT_2025", "LH_OSCODA_PIER_REVIEW"]),
    ]),
    target("steelhead", "primary", [
      mode("oscoda_mi", "steelhead", "spring_pier", 7.4, [
        ["03-06", 0],
        ["03-26", 0.48],
        ["04-17", 1],
        ["05-04", 0.83],
        ["05-26", 0.38],
        ["06-17", 0],
      ], ["LH_OSCODA_PIER_REVIEW"]),
      mode("oscoda_mi", "steelhead", "fall_pier", 5.3, [
        ["09-22", 0],
        ["10-08", 0.37],
        ["10-31", 1],
        ["11-15", 0.72],
        ["12-10", 0.24],
        ["01-06", 0],
      ], ["LH_OSCODA_OCT_2025", "LH_OSCODA_PIER_REVIEW"]),
    ]),
    target("walleye", "primary", [
      mode("oscoda_mi", "walleye", "spring_early_summer_pier", 6.8, [
        ["03-24", 0],
        ["04-13", 0.45],
        ["05-08", 0.90],
        ["05-27", 1],
        ["06-18", 0.77],
        ["07-26", 0.35],
        ["08-20", 0],
      ], ["LH_OSCODA_MAY_2024", "LH_OSCODA_JUN_2026", "LH_OSCODA_JUN_2018"]),
      mode("oscoda_mi", "walleye", "fall_pier", 4.8, [
        ["08-24", 0],
        ["09-09", 0.50],
        ["09-22", 1],
        ["10-09", 0.68],
        ["11-07", 0.30],
        ["12-05", 0],
      ], ["LH_OSCODA_SEP_2026", "LH_OSCODA_TAWAS_NOV_2019"]),
    ]),
    target("coho_salmon", "secondary", [
      mode("oscoda_mi", "coho_salmon", "spring_pier", 4.4, [
        ["03-15", 0],
        ["04-01", 0.57],
        ["04-20", 1],
        ["05-09", 0.67],
        ["06-01", 0.16],
        ["06-23", 0],
      ], ["LH_OSCODA_PIER_REVIEW"]),
      mode("oscoda_mi", "coho_salmon", "fall_pier", 6.5, [
        ["08-25", 0],
        ["09-10", 0.57],
        ["09-28", 1],
        ["10-12", 0.9],
        ["10-25", 0.57],
        ["11-13", 0.17],
        ["12-03", 0],
      ], ["LH_OSCODA_SEP_2026", "LH_OSCODA_OCT_2026"]),
    ]),
    target("chinook_salmon", "secondary"),
    target("smallmouth_bass", "primary"),
    target("channel_catfish", "primary"),
    target("freshwater_drum", "primary"),
    target("brown_trout", "secondary", [
      mode("oscoda_mi", "brown_trout", "spring_pier", 4.3, [
        ["03-12", 0],
        ["03-30", 0.59],
        ["04-14", 1],
        ["05-06", 0.78],
        ["05-24", 0.41],
        ["06-18", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_NORTHEAST_APR_10_2024"]),
    ]),
    target("northern_pike", "secondary", [
      mode("oscoda_mi", "northern_pike", "summer_fall_pier", 3.8, [
        ["05-15", 0],
        ["06-15", 0.49],
        ["08-24", 0.90],
        ["09-22", 1],
        ["10-17", 0.62],
        ["11-10", 0.17],
        ["11-29", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_OSCODA_PIKE_AUG_2014"]),
    ]),
    target("lake_trout", "secondary", [
      mode("oscoda_mi", "lake_trout", "spring_pier", 4.6, [
        ["03-12", 0],
        ["03-25", 0.23],
        ["04-09", 0.39],
        ["04-30", 1],
        ["05-16", 0.82],
        ["05-31", 0.38],
        ["06-16", 0],
      ], [
        "LH_OSCODA_APR_2017",
        "LH_TAWAS_GATEWAY_APR_2021",
        "LH_OSCODA_MAY_2019",
        "LH_OSCODA_MAR_2026",
      ]),
      mode("oscoda_mi", "lake_trout", "fall_pier", 3.6, [
        ["10-10", 0],
        ["10-30", 0.76],
        ["11-08", 1],
        ["11-19", 0.69],
        ["12-04", 0.19],
        ["12-19", 0],
      ], ["LH_OSCODA_NOV_2018", "LH_TAWAS_OCT_2024"]),
    ]),
    target("lake_whitefish", "secondary", [
      mode("oscoda_mi", "lake_whitefish", "late_fall_pier", 3.7, [
        ["10-21", 0],
        ["11-06", 0.61],
        ["11-17", 1],
        ["11-26", 0.69],
        ["12-12", 0.20],
        ["12-29", 0],
      ], [
        "LH_DNR_BETTER_WATERS",
        "LH_OSCODA_NOV_2018",
        "LH_OSCODA_TAWAS_NOV_2019",
      ]),
    ]),
    target("burbot", "secondary", [
      mode("oscoda_mi", "burbot", "late_fall_pier_night", 3.8, [
        ["10-17", 0],
        ["10-31", 0.48],
        ["11-14", 0.90],
        ["11-21", 1],
        ["12-05", 0.72],
        ["12-20", 0.34],
        ["01-10", 0],
      ], ["LH_OSCODA_BURBOT_DNR_2018", "LH_OSCODA_BURBOT_PIER_2020"]),
    ]),
  ],
  rogers_city_mi: [
    target("atlantic_salmon", "primary"),
    target("steelhead", "primary", [
      mode("rogers_city_mi", "steelhead", "spring_breakwall", 6, [
        ["03-09", 0],
        ["03-27", 0.42],
        ["04-22", 1],
        ["05-12", 0.71],
        ["06-05", 0.21],
        ["06-28", 0],
      ], ["LH_ROGERS_APR_2024", "MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
      mode("rogers_city_mi", "steelhead", "fall_breakwall", 5.4, [
        ["09-13", 0],
        ["10-04", 0.47],
        ["10-24", 1],
        ["11-15", 0.68],
        ["12-10", 0.28],
        ["01-12", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("brown_trout", "primary", [
      mode("rogers_city_mi", "brown_trout", "spring_breakwall", 5.5, [
        ["03-12", 0],
        ["04-01", 0.46],
        ["04-22", 1],
        ["05-08", 0.85],
        ["05-27", 0.45],
        ["06-24", 0],
      ], ["MI_CREEL_DASHBOARD"]),
      mode("rogers_city_mi", "brown_trout", "fall_breakwall", 3.9, [
        ["08-26", 0],
        ["09-17", 0.60],
        ["10-11", 1],
        ["10-29", 0.74],
        ["11-21", 0.29],
        ["12-14", 0],
      ], ["MI_CREEL_DASHBOARD"]),
    ]),
    target("smallmouth_bass", "primary"),
    target("chinook_salmon", "secondary"),
    target("walleye", "secondary"),
    target("lake_trout", "secondary", [
      mode("rogers_city_mi", "lake_trout", "spring_breakwall", 5.1, [
        ["03-18", 0],
        ["04-04", 0.45],
        ["04-27", 1],
        ["05-17", 0.80],
        ["06-08", 0.34],
        ["06-28", 0],
      ], [
        "MI_CREEL_DASHBOARD",
        "LH_DNR_BETTER_WATERS",
        "LH_MI_LAKE_TROUT_2026",
      ]),
    ], [{
      startMonthDay: "10-01",
      endMonthDay: "12-31",
      reasonCode: "species_regulation_closed",
      evidenceIds: ["LH_MI_LAKE_TROUT_2026"],
    }]),
  ],
  harrisville_mi: [
    target("chinook_salmon", "primary", [
      mode("harrisville_mi", "chinook_salmon", "fall_marina_docks", 6.6, [
        ["08-12", 0],
        ["09-04", 0.42],
        ["09-23", 0.86],
        ["10-04", 1],
        ["10-18", 0.70],
        ["11-06", 0.21],
        ["11-26", 0],
      ], [
        "MI_CREEL_DASHBOARD",
        "LH_HARRISVILLE_ADVISORY_2025",
        "LH_HARRISVILLE_OCT_2026",
      ]),
    ]),
    target("coho_salmon", "primary", [
      mode("harrisville_mi", "coho_salmon", "spring_harbor", 3.9, [
        ["03-28", 0],
        ["04-11", 0.46],
        ["04-23", 1],
        ["05-06", 0.68],
        ["05-26", 0.19],
        ["06-16", 0],
      ], ["LH_HARRISVILLE_APR_2025"]),
      mode("harrisville_mi", "coho_salmon", "fall_marina_docks", 6.2, [
        ["09-07", 0],
        ["09-24", 0.49],
        ["10-08", 1],
        ["10-25", 0.80],
        ["11-10", 0.36],
        ["12-02", 0],
      ], ["LH_HARRISVILLE_ADVISORY_2025", "LH_HARRISVILLE_OCT_2026"]),
    ]),
    target("steelhead", "primary", [
      mode("harrisville_mi", "steelhead", "spring_harbor", 5.2, [
        ["03-12", 0],
        ["03-30", 0.42],
        ["04-22", 1],
        ["05-10", 0.68],
        ["05-27", 0.21],
        ["06-18", 0],
      ], [
        "LH_HARRISVILLE_APR_2025",
        "LH_NORTHEAST_APR_10_2024",
        "LH_HARRISVILLE_ATLANTIC_APR_2024",
      ]),
      mode("harrisville_mi", "steelhead", "fall_harbor", 5.1, [
        ["09-07", 0],
        ["09-26", 0.60],
        ["10-14", 1],
        ["11-02", 0.67],
        ["11-25", 0.23],
        ["12-19", 0],
      ], [
        "MI_CREEL_DASHBOARD",
        "LH_HARRISVILLE_OCT_2026",
        "LH_OSCODA_SEP_2026",
      ]),
    ]),
    target("brown_trout", "secondary", [
      mode("harrisville_mi", "brown_trout", "late_fall_open_water", 5, [
        ["09-27", 0],
        ["10-15", 0.37],
        ["11-12", 0.78],
        ["11-30", 1],
        ["12-15", 0.79],
        ["01-04", 0.39],
        ["01-27", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_HARRISVILLE_ADVISORY_2023"]),
    ]),
    target("atlantic_salmon", "primary", [
      mode("harrisville_mi", "atlantic_salmon", "spring_harbor", 5.2, [
        ["03-25", 0],
        ["04-10", 0.60],
        ["04-23", 1],
        ["05-10", 0.71],
        ["05-30", 0.25],
        ["06-19", 0],
      ], [
        "LH_NORTHEAST_APR_10_2024",
        "LH_HARRISVILLE_ATLANTIC_APR_2024",
        "LH_HARRISVILLE_ATLANTIC_LATE_APR_2024",
      ]),
      mode("harrisville_mi", "atlantic_salmon", "fall_harbor", 3.9, [
        ["09-13", 0],
        ["09-29", 0.42],
        ["10-20", 1],
        ["11-05", 0.63],
        ["11-24", 0.16],
        ["12-15", 0],
      ], ["MI_ROADMAP_LH", "LH_HARRISVILLE_ADVISORY_FALL_2022"]),
    ]),
    target("northern_pike", "secondary", [
      mode("harrisville_mi", "northern_pike", "warm_season_harbor", 3.9, [
        ["04-18", 0],
        ["05-18", 0.76],
        ["06-08", 0.73],
        ["07-20", 0.68],
        ["08-18", 1],
        ["09-12", 0.72],
        ["10-12", 0.24],
        ["11-06", 0],
      ], [
        "LH_HARRISVILLE_MAY_2026",
        "LH_HARRISVILLE_AUG_2026",
        "LH_HARRISVILLE_HARBOR_CATCHES",
      ]),
    ]),
    target("smallmouth_bass", "secondary", [
      mode("harrisville_mi", "smallmouth_bass", "warm_season_marina", 4.6, [
        ["04-26", 0],
        ["05-16", 0.65],
        ["05-29", 0.89],
        ["06-23", 1],
        ["07-25", 0.70],
        ["08-24", 0.34],
        ["09-24", 0],
      ], [
        "LH_HARRISVILLE_MAY_27_2026",
        "LH_HARRISVILLE_DOCKS_JUN_2024",
        "LH_HARRISVILLE_CITY_FISHING",
      ]),
    ]),
    target("walleye", "secondary", [
      mode("harrisville_mi", "walleye", "spring_marina", 3.9, [
        ["04-16", 0],
        ["05-06", 0.57],
        ["05-22", 1],
        ["06-06", 0.70],
        ["06-28", 0.20],
        ["07-19", 0],
      ], [
        "MI_CREEL_DASHBOARD",
        "LH_HARRISVILLE_MAY_2026",
        "LH_HARRISVILLE_CITY_FISHING",
      ]),
    ]),
  ],
  alpena_mi: [
    target("atlantic_salmon", "primary", [
      mode("alpena_mi", "atlantic_salmon", "spring_pier", 4.6, [
        ["03-18", 0],
        ["04-01", 0.51],
        ["04-17", 1],
        ["05-05", 0.77],
        ["05-28", 0.35],
        ["06-25", 0],
      ], ["LH_ALPENA_ATLANTIC_APR_2025", "LH_DNR_BETTER_WATERS"]),
      mode("alpena_mi", "atlantic_salmon", "fall_pier", 3.9, [
        ["09-09", 0],
        ["09-28", 0.39],
        ["10-17", 1],
        ["11-04", 0.61],
        ["11-27", 0.16],
        ["12-21", 0],
      ], ["LH_ALPENA_ATLANTIC_OCT_2025", "LH_DNR_BETTER_WATERS"]),
    ]),
    {
      ...target("steelhead", "primary", [
        mode("alpena_mi", "steelhead", "spring_thunder_bay_river", 6.5, [
          ["02-18", 0],
          ["03-10", 0.46],
          ["03-27", 0.86],
          ["04-10", 1],
          ["04-28", 0.76],
          ["05-16", 0.34],
          ["06-08", 0],
        ], [
          "LH_ALPENA_STEELHEAD_APR_2024",
          "LH_ALPENA_STEELHEAD_APR_2026",
          "LH_ALPENA_LAMARRE_PLATFORM",
        ]),
        mode("alpena_mi", "steelhead", "fall_thunder_bay_river", 5.6, [
          ["09-18", 0],
          ["10-08", 0.45],
          ["10-29", 1],
          ["11-22", 0.83],
          ["12-12", 0.50],
          ["01-07", 0.17],
          ["02-04", 0],
        ], [
          "LH_ALPENA_STEELHEAD_OCT_2025",
          "LH_ALPENA_STEELHEAD_OCT_2026",
          "LH_ALPENA_LAMARRE_PLATFORM",
        ]),
      ]),
      riverName: "Thunder Bay River",
    },
    {
      ...target("coho_salmon", "secondary", [
        mode("alpena_mi", "coho_salmon", "fall_thunder_bay_river", 4.7, [
          ["09-16", 0],
          ["10-02", 0.47],
          ["10-21", 1],
          ["11-04", 0.72],
          ["11-25", 0.22],
          ["12-13", 0],
        ], [
          "LH_ALPENA_STEELHEAD_OCT_2025",
          "LH_ALPENA_COHO_OCT_2026",
          "LH_ALPENA_LAMARRE_PLATFORM",
        ]),
      ]),
      riverName: "Thunder Bay River",
    },
    target("walleye", "primary", [
      mode("alpena_mi", "walleye", "spring_pier", 7.4, [
        ["03-25", 0],
        ["04-14", 0.56],
        ["05-12", 1],
        ["05-27", 0.86],
        ["06-19", 0.51],
        ["07-27", 0.17],
        ["08-21", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_ALPENA_APR_2019", "LH_ALPENA_MAY_2017"]),
      mode("alpena_mi", "walleye", "fall_pier", 5.4, [
        ["08-10", 0],
        ["08-27", 0.63],
        ["09-10", 1],
        ["09-30", 0.70],
        ["10-25", 0.20],
        ["11-15", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_ALPENA_SEP_2024"]),
    ]),
    target("smallmouth_bass", "primary"),
    target("brown_trout", "secondary", [
      mode("alpena_mi", "brown_trout", "spring_breakwall", 5.4, [
        ["03-04", 0],
        ["03-22", 0.37],
        ["04-13", 0.77],
        ["04-29", 1],
        ["05-16", 0.79],
        ["05-30", 0.39],
        ["06-21", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_ALPENA_APR_2019", "LH_ALPENA_MAY_2017"]),
    ]),
    target("chinook_salmon", "secondary", [
      mode("alpena_mi", "chinook_salmon", "fall_pier", 5.4, [
        ["08-17", 0],
        ["09-04", 0.47],
        ["09-21", 1],
        ["10-08", 0.79],
        ["10-26", 0.33],
        ["11-18", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_ALPENA_SEP_2024", "LH_OSCODA_SEP_2026"]),
    ]),
    target("yellow_perch", "secondary", [
      mode("alpena_mi", "yellow_perch", "fall_harbor", 4.6, [
        ["08-24", 0],
        ["09-14", 0.42],
        ["10-12", 1],
        ["10-28", 0.68],
        ["11-23", 0.18],
        ["12-09", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_DNR_BETTER_WATERS"]),
    ]),
    target("northern_pike", "secondary", [
      mode("alpena_mi", "northern_pike", "summer_fall_pier", 5.5, [
        ["05-06", 0],
        ["05-30", 0.39],
        ["07-03", 0.68],
        ["08-20", 1],
        ["09-19", 0.83],
        ["10-18", 0.44],
        ["11-12", 0],
      ], ["MI_CREEL_DASHBOARD", "LH_ALPENA_SEP_2024", "LH_ALPENA_AUG_2026"]),
    ]),
    target("lake_whitefish", "secondary", [
      mode("alpena_mi", "lake_whitefish", "late_fall_breakwall", 3.6, [
        ["10-23", 0],
        ["11-08", 0.43],
        ["11-19", 1],
        ["12-01", 0.79],
        ["12-17", 0.25],
        ["01-03", 0],
      ], [
        "LH_DNR_BETTER_WATERS",
        "LH_ALPENA_WHITEFISH_DNR_2002",
        "LH_ALPENA_WHITEFISH_2006",
      ]),
    ]),
  ],
};

export function addAuditedPierStructures(
  cityId: string,
  structures: PierCastStructureRead[],
): PierCastStructureRead[] {
  return cityId === "alpena_mi" &&
      !structures.some((structure) =>
        structure.structureId === alpenaLamarrePlatform.structureId
      )
    ? [...structures, alpenaLamarrePlatform]
    : structures;
}

export function getAuditedPierTargets(
  cityId: string,
): readonly Target[] | null {
  return Object.hasOwn(targetsByCity, cityId)
    ? targetsByCity[cityId as PierCastCityId] ?? null
    : null;
}

export function getAuditedPierTarget(
  cityId: string,
  speciesId: PierCastSpeciesId,
) {
  return getAuditedPierTargets(cityId)?.find((target) =>
    target.speciesId === speciesId
  );
}

export function getAuditedPierPair(
  cityId: string,
  speciesId: PierCastSpeciesId,
): PierCastV3PairCalibration | null {
  const target = getAuditedPierTarget(cityId, speciesId);
  if (!target?.modes) return null;
  return {
    pairKey: `${cityId}/${speciesId}`,
    cityId: cityId as PierCastCityId,
    speciesId,
    ratingEnabled: false,
    publicEnabled: false,
    promotionEligible: false,
    modes: target.modes,
    ...(target.closedWindows ? { closedWindows: target.closedWindows } : {}),
  };
}
