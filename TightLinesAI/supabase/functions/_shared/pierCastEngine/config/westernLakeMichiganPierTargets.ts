import type { PierCastStructureRead } from "../../../../../lib/pierCastContracts.ts";
import type { PierCastSpeciesId } from "../types.ts";
import type { AuditedPierTarget } from "./pierTargetAudit.ts";
import {
  getPierCastV3PairCalibration,
  getPierCastV3TemperatureCurve,
  type PierCastV3OpportunityMode,
} from "./v3Calibration.ts";

type WesternPierCity =
  | "two_rivers_wi"
  | "manitowoc_wi"
  | "kewaunee_wi"
  | "algoma_wi"
  | "waukegan_il";

type Knots = readonly (readonly [monthDay: string, availability: number])[];
type ModeReview = {
  modeId: string;
  knots: Knots;
  evidence: readonly string[];
};
type SalmonReview = {
  chinookFall: ModeReview;
  cohoFall: ModeReview;
  steelheadFall: ModeReview;
  steelheadSummer?: ModeReview;
};

function reviewedMode(
  cityId: WesternPierCity,
  speciesId: PierCastSpeciesId,
  strength: number,
  review: ModeReview,
  inherited?: PierCastV3OpportunityMode,
): PierCastV3OpportunityMode {
  const thermalCurveId = inherited?.thermalCurveId ??
    getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) throw new Error(`Missing pier thermal curve for ${speciesId}`);
  return {
    modeCalibrationId: `${cityId}__${speciesId}__${review.modeId}__western_lm_piers_v1`,
    modeId: review.modeId,
    modeName: review.modeId.replaceAll("_", " "),
    evidenceGrade: "B",
    fisheryStrength: strength,
    availabilityKnots: review.knots.map(([monthDay, availability]) => ({ monthDay, availability })),
    thermalCurveId,
    fisheryEvidenceIds: [...new Set([
      ...review.evidence,
      ...(inherited?.fisheryEvidenceIds ?? []),
    ])],
    limitations: [
      "Open-water pier and public harbor-edge timing is estimated from local evidence.",
      "Nearshore surface water may differ from the water inside the harbor or at fishing depth.",
    ],
    promotionEligible: false,
  };
}

function existingTarget(
  cityId: WesternPierCity,
  speciesId: PierCastSpeciesId,
  tier: AuditedPierTarget["tier"],
  reviews: readonly ModeReview[] = [],
  removedModes: readonly string[] = [],
): AuditedPierTarget {
  const pair = getPierCastV3PairCalibration(cityId, speciesId);
  if (!pair || reviews.some(({ modeId }) => !pair.modes.some((mode) => mode.modeId === modeId))) {
    throw new Error(`Missing existing pier calibration for ${cityId}/${speciesId}`);
  }
  return {
    speciesId,
    tier,
    modes: pair.modes.filter(({ modeId }) => !removedModes.includes(modeId)).map((mode) => {
      const review = reviews.find(({ modeId }) => modeId === mode.modeId);
      return review ? reviewedMode(cityId, speciesId, mode.fisheryStrength, review, mode) : mode;
    }),
    closedWindows: pair.closedWindows,
  };
}

function newModeTarget(
  cityId: WesternPierCity,
  speciesId: PierCastSpeciesId,
  tier: AuditedPierTarget["tier"],
  modes: readonly (ModeReview & { strength: number })[],
): AuditedPierTarget {
  return {
    speciesId,
    tier,
    modes: modes.map((mode) => reviewedMode(cityId, speciesId, mode.strength, mode)),
  };
}

function fall(knots: Knots, evidence: readonly string[]): ModeReview {
  return { modeId: "fall_harbor_staging", knots, evidence };
}

function summerSteelhead(knots: Knots, evidence: readonly string[]): ModeReview {
  return { modeId: "summer_coldwater_pulse", knots, evidence };
}

function salmonids(cityId: WesternPierCity, review: SalmonReview): AuditedPierTarget[] {
  const summer: ModeReview = {
    modeId: "summer_coldwater_pulse",
    knots: [["06-20", 0], ["07-12", 0.42], ["08-05", 0.68], ["08-25", 0.45], ["09-10", 0]],
    evidence: cityId === "waukegan_il" ? ["WLM_IL_FISHERY", "WLM_WAUK_PIER_GUIDE"] : ["WLM_WI_CREEL_MODES"],
  };
  const chinook = [summer, review.chinookFall];
  const removeChinookModes: string[] = [];
  if (cityId === "waukegan_il") {
    chinook.push({
      modeId: "spring_nearshore_transient",
      knots: [["03-20", 0], ["04-12", 0.40], ["05-03", 0.69], ["05-27", 0.42], ["06-18", 0]],
      evidence: ["WLM_WAUK_PIER_GUIDE", "WLM_INHS_2023", "WLM_INHS_2024"],
    });
  } else {
    removeChinookModes.push("spring_nearshore_transient");
  }
  const steelhead = [review.steelheadFall];
  if (review.steelheadSummer) steelhead.push(review.steelheadSummer);
  return [
    existingTarget(cityId, "chinook_salmon", "primary", chinook, removeChinookModes),
    existingTarget(cityId, "coho_salmon", "primary", [summer, review.cohoFall]),
    existingTarget(cityId, "steelhead", "primary", steelhead),
  ];
}

function wisconsinBrown(
  cityId: Exclude<WesternPierCity, "waukegan_il">,
  spring: Knots,
  autumn: Knots,
  localEvidence: readonly string[],
): AuditedPierTarget {
  const evidence = ["WLM_WI_CLOSE_TO_HOME", "WLM_WI_CREEL_MODES", ...localEvidence];
  return existingTarget(cityId, "brown_trout", "primary", [
    { modeId: "spring_nearshore", knots: spring, evidence },
    { modeId: "fall_harbor", knots: autumn, evidence },
  ]);
}

const targetsByCity: Readonly<Record<WesternPierCity, readonly AuditedPierTarget[]>> = {
  two_rivers_wi: [
    ...salmonids("two_rivers_wi", {
      chinookFall: fall([
        ["07-28", 0], ["08-17", 0.48], ["09-07", 1], ["09-24", 0.80],
        ["10-15", 0.49], ["11-01", 0.24], ["11-27", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_WI_SEPT_2019_EARLY", "WLM_WI_SEPT_2019_LATE"]),
      cohoFall: fall([
        ["08-23", 0], ["09-14", 0.54], ["10-03", 1], ["10-22", 0.74],
        ["11-11", 0.36], ["12-06", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_TWO_RIVERS_HISTORIC_PIER", "WLM_WI_CREEL_MODES"]),
      steelheadFall: fall([
        ["08-24", 0], ["09-16", 0.48], ["10-19", 1], ["11-13", 0.73],
        ["12-08", 0.30], ["01-03", 0],
      ], ["WLM_TWO_RIVERS_HISTORIC_PIER", "WLM_WI_CLOSE_TO_HOME", "WLM_WI_CREEL_MODES"]),
      steelheadSummer: summerSteelhead([
        ["06-13", 0], ["07-07", 0.43], ["07-25", 0.69], ["08-24", 0.46], ["09-12", 0],
      ], ["WLM_WI_CREEL_MODES"]),
    }),
    wisconsinBrown("two_rivers_wi", [
      ["01-18", 0.25], ["02-18", 0.42], ["03-22", 0.70], ["04-14", 1],
      ["05-20", 0.64], ["06-17", 0.16], ["07-05", 0], ["11-24", 0.15],
    ], [
      ["08-12", 0], ["09-08", 0.56], ["10-03", 0.72], ["10-28", 0.61],
      ["11-20", 0.43], ["12-17", 0.18], ["01-10", 0],
    ], ["WLM_WI_SEPT_2010", "WLM_TWO_RIVERS_HISTORIC_PIER"]),
  ],
  manitowoc_wi: [
    ...salmonids("manitowoc_wi", {
      chinookFall: fall([
        ["07-28", 0], ["08-19", 0.51], ["09-10", 1], ["09-27", 0.81],
        ["10-17", 0.49], ["11-04", 0.25], ["11-29", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_WI_SEPT_2019_EARLY", "WLM_CUB_REPORTS_2026"]),
      cohoFall: fall([
        ["08-18", 0], ["09-13", 0.49], ["10-08", 1], ["10-28", 0.72],
        ["11-17", 0.35], ["12-09", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_CUB_REPORTS_2026", "WLM_WI_CREEL_MODES"]),
      steelheadFall: fall([
        ["08-22", 0], ["09-14", 0.46], ["10-16", 1], ["11-12", 0.72],
        ["12-07", 0.28], ["01-02", 0],
      ], ["WLM_CUB_REPORTS_2026", "WLM_WI_CLOSE_TO_HOME", "WLM_WI_CREEL_MODES"]),
      steelheadSummer: summerSteelhead([
        ["05-26", 0], ["06-17", 0.81], ["07-08", 1], ["08-04", 0.77],
        ["08-27", 0.35], ["09-15", 0],
      ], ["WLM_CUB_REPORTS_2026", "WLM_WI_CREEL_MODES"]),
    }),
    wisconsinBrown("manitowoc_wi", [
      ["01-23", 0.25], ["02-21", 0.43], ["03-24", 0.73], ["04-17", 1],
      ["05-23", 0.66], ["06-18", 0.17], ["07-06", 0], ["11-26", 0.15],
    ], [
      ["08-10", 0], ["09-05", 0.61], ["09-25", 0.73], ["10-24", 0.60],
      ["11-16", 0.45], ["12-18", 0.19], ["01-10", 0],
    ], ["WLM_WI_SEPT_2010", "WLM_WI_MARINA_RULES"]),
    existingTarget("manitowoc_wi", "smallmouth_bass", "secondary"),
    existingTarget("manitowoc_wi", "northern_pike", "secondary"),
  ],
  kewaunee_wi: [
    ...salmonids("kewaunee_wi", {
      chinookFall: fall([
        ["07-23", 0], ["08-14", 0.47], ["09-08", 1], ["09-25", 0.83],
        ["10-08", 0.65], ["10-23", 0.41], ["11-13", 0.13], ["12-01", 0],
      ], ["WLM_WI_OCT_2026", "WLM_WI_PIERS_FALL_2025", "WLM_WI_OCT_2021"]),
      cohoFall: fall([
        ["08-23", 0], ["09-14", 0.51], ["10-07", 1], ["10-24", 0.80],
        ["11-15", 0.39], ["12-07", 0],
      ], ["WLM_WI_OCT_2026", "WLM_WI_CREEL_MODES"]),
      steelheadFall: fall([
        ["08-22", 0], ["09-16", 0.54], ["10-24", 1], ["11-16", 0.77],
        ["12-11", 0.35], ["01-06", 0],
      ], ["WLM_CUB_REPORTS_2026", "WLM_WI_PIERS_FALL_2025"]),
    }),
    wisconsinBrown("kewaunee_wi", [
      ["01-16", 0.32], ["02-18", 0.46], ["03-25", 0.72], ["04-18", 1],
      ["05-22", 0.78], ["06-20", 0.22], ["07-09", 0], ["11-28", 0.21],
    ], [
      ["08-23", 0], ["09-13", 0.41], ["10-16", 0.79], ["11-04", 0.93],
      ["11-25", 0.71], ["12-18", 0.38], ["01-14", 0],
    ], ["WLM_WI_PIERS_FALL_2025", "WLM_WI_DNR_NORTH_ARCHIVE"]),
    newModeTarget("kewaunee_wi", "lake_trout", "secondary", [{
      modeId: "spring_lighthouse_pier",
      strength: 3.9,
      knots: [
        ["02-20", 0], ["03-22", 0.42], ["04-24", 0.79], ["05-15", 1],
        ["06-05", 0.53], ["06-27", 0],
      ],
      evidence: ["WLM_WI_DNR_NORTH_ARCHIVE", "WLM_WI_CREEL_MODES"],
    }, {
      modeId: "fall_winter_pier",
      strength: 3.6,
      knots: [
        ["01-12", 0.51], ["02-12", 0.44], ["02-28", 0.37], ["03-23", 0],
        ["09-29", 0], ["10-24", 0.69], ["11-12", 1], ["12-01", 0.71], ["12-21", 0.59],
      ],
      evidence: ["WLM_WI_DNR_NORTH_ARCHIVE", "WLM_WI_LAKERS_DNR_SHORE"],
    }]),
  ],
  algoma_wi: [
    ...salmonids("algoma_wi", {
      chinookFall: fall([
        ["07-24", 0], ["08-15", 0.49], ["09-09", 1], ["09-26", 0.84],
        ["10-11", 0.61], ["10-25", 0.34], ["11-15", 0.12], ["12-02", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_WI_PIERS_FALL_2025", "WLM_WI_OCT_2026", "WLM_WI_OCT_2021"]),
      cohoFall: fall([
        ["08-16", 0], ["09-10", 0.51], ["10-06", 1], ["10-25", 0.81],
        ["11-16", 0.42], ["12-11", 0],
      ], ["WLM_WI_SEPT_2010", "WLM_WI_PIERS_FALL_2025", "WLM_WI_OCT_2026"]),
      steelheadFall: fall([
        ["08-23", 0], ["09-15", 0.50], ["10-23", 1], ["11-13", 0.75],
        ["12-09", 0.31], ["01-03", 0],
      ], ["WLM_WI_PIERS_FALL_2025", "WLM_TWO_RIVERS_HISTORIC_PIER", "WLM_WI_CREEL_MODES"]),
      steelheadSummer: summerSteelhead([
        ["06-09", 0], ["07-02", 0.40], ["07-24", 0.71], ["08-24", 0.46], ["09-15", 0],
      ], ["WLM_WI_CREEL_MODES", "WLM_CUB_REPORTS_2026"]),
    }),
    wisconsinBrown("algoma_wi", [
      ["01-20", 0.28], ["02-20", 0.42], ["03-24", 0.72], ["04-19", 1],
      ["05-24", 0.69], ["06-20", 0.19], ["07-10", 0], ["11-26", 0.19],
    ], [
      ["08-14", 0], ["09-09", 0.67], ["10-03", 0.85], ["10-25", 0.72],
      ["11-18", 0.52], ["12-18", 0.23], ["01-11", 0],
    ], ["WLM_WI_SEPT_2010", "WLM_WI_DNR_NORTH_ARCHIVE"]),
    newModeTarget("algoma_wi", "northern_pike", "secondary", [{
      modeId: "fall_harbor_mouth",
      strength: 3.9,
      knots: [
        ["07-28", 0], ["08-22", 0.44], ["09-23", 1], ["10-17", 0.64],
        ["11-10", 0.26], ["12-01", 0],
      ],
      evidence: ["WLM_WI_SEPT_2010", "WLM_WI_SEPT_2019_LATE", "WLM_WI_CLOSE_TO_HOME", "WLM_ALGOMA_VISITOR_GUIDE"],
    }]),
  ],
  waukegan_il: [
    ...salmonids("waukegan_il", {
      chinookFall: fall([
        ["07-29", 0], ["08-24", 0.53], ["09-14", 1], ["09-27", 0.81],
        ["10-13", 0.41], ["10-29", 0.14], ["11-18", 0],
      ], ["WLM_WAUK_PIER_GUIDE", "WLM_WAUK_FALL_2019", "WLM_IL_FISHERY"]),
      cohoFall: fall([
        ["08-22", 0], ["09-15", 0.48], ["10-08", 1], ["10-27", 0.70],
        ["11-16", 0.31], ["12-09", 0],
      ], ["WLM_WAUK_PIER_GUIDE", "WLM_IL_FISHERY", "WLM_WAUK_FALL_2019"]),
      steelheadFall: fall([
        ["08-25", 0], ["09-19", 0.41], ["10-24", 1], ["11-17", 0.79],
        ["12-14", 0.36], ["01-09", 0],
      ], ["WLM_WAUK_PIER_GUIDE", "WLM_WAUK_PIER_BROWNS_STEELHEAD"]),
      steelheadSummer: summerSteelhead([
        ["06-15", 0], ["07-05", 0.27], ["07-22", 0.55], ["08-20", 0.32], ["09-09", 0],
      ], ["WLM_WAUK_PIER_GUIDE", "WLM_INHS_2023", "WLM_INHS_2024"]),
    }),
    newModeTarget("waukegan_il", "brown_trout", "primary", [{
      modeId: "spring_pier_and_south_rocks",
      strength: 7,
      knots: [
        ["01-10", 0.28], ["02-14", 0.55], ["03-12", 0.82], ["04-03", 1],
        ["04-27", 0.79], ["05-23", 0.47], ["06-23", 0],
        ["11-10", 0], ["12-10", 0.24],
      ],
      evidence: ["WLM_WAUK_SOUTH_ROCKS_MARCH_2025", "WLM_WAUK_PIER_GUIDE", "WLM_IL_FISHERY"],
    }, {
      modeId: "fall_government_pier",
      strength: 6.6,
      knots: [
        ["08-24", 0], ["09-20", 0.44], ["10-19", 0.86], ["11-12", 0.94],
        ["12-01", 0.69], ["12-19", 0.43], ["01-15", 0.21], ["02-14", 0],
      ],
      evidence: ["WLM_WAUK_PIER_GUIDE", "WLM_WAUK_PIER_BROWNS_STEELHEAD", "WLM_WAUK_BROWN_OCT_2020"],
    }]),
    existingTarget("waukegan_il", "yellow_perch", "primary", [{
      modeId: "spring_harbor_schooling",
      knots: [
        ["01-15", 0.13], ["03-01", 0.40], ["04-12", 1], ["04-30", 0.62],
        ["05-01", 0], ["06-15", 0], ["06-25", 0.49], ["07-13", 0.63],
        ["08-15", 0.27], ["09-07", 0.18], ["09-25", 0.33], ["11-14", 0.14], ["12-18", 0.12],
      ],
      evidence: ["WLM_INHS_2023", "WLM_INHS_2024", "WLM_WAUK_PIER_GUIDE", "WLM_WAUK_FALL_2019", "WLM_IL_PERCH_CLOSURE"],
    }]),
  ],
};

export function getWesternLakeMichiganPierTargets(cityId: string): readonly AuditedPierTarget[] | null {
  return Object.hasOwn(targetsByCity, cityId) ? targetsByCity[cityId as WesternPierCity] : null;
}

export function projectWesternLakeMichiganPierStructures(
  cityId: string,
  structures: PierCastStructureRead[],
): PierCastStructureRead[] {
  if (cityId !== "algoma_wi") return structures;
  return structures.map((structure) => {
    if (structure.structureId === "algoma_south_breakwater") {
      return {
        ...structure,
        accessStatus: "route_unverified",
        liveAccessStatus: "not_live_checked",
        accessEvidence: [{
          evidenceId: "WLM_ALGOMA_SOUTH_WORK_2026",
          authority: "Door County Daily News, citing the City of Algoma",
          title: "Algoma south breakwater wall nears completion",
          url: "https://doorcountydailynews.com/news/903473/algoma-south-breakwater-wall-nears-completion",
          reviewedAt: "2026-12-09",
        }, {
          evidenceId: "WLM_CUB_REPORTS_2026",
          authority: "Cub Radio",
          title: "July 2, 2026 report with anglers on the south pier",
          url: "https://www.cubradio.com/post/dnr-fishing-report-as-of-5-30-24",
          reviewedAt: "2026-12-09",
        }],
        limitation: "Anglers were reported on the south pier in July 2026 after major repair work. Check posted access for the current public route.",
      };
    }
    if (structure.structureId === "algoma_north_pier") {
      return {
        ...structure,
        displayName: "North pier",
        accessStatus: "reported_closed",
        accessRoute: null,
        liveAccessStatus: "reported_closed",
        accessEvidence: [{
          evidenceId: "WLM_ALGOMA_NORTH_CLOSED_2026",
          authority: "Door County Daily News, citing Roen Salvage",
          title: "Algoma north pier winter construction closure",
          url: "https://doorcountydailynews.com/news/963569",
          reviewedAt: "2026-12-09",
        }],
        limitation: "The contractor reported the north pier closed for winter construction, with work planned to resume in spring 2027.",
      };
    }
    return structure;
  });
}
