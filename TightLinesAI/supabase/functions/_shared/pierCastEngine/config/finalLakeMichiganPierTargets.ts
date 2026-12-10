import type { PierCastSpeciesId } from "../types.ts";
import type { AuditedPierTarget } from "./pierTargetAudit.ts";
import {
  getPierCastV3TemperatureCurve,
  type PierCastV3PairCalibration,
} from "./v3Calibration.ts";

type City = "chicago_il" | "frankfort_elberta_mi" | "charlevoix_mi";
type Knot = readonly [monthDay: string, availability: number];
type Mode = {
  id: string;
  strength: number;
  evidenceIds: readonly string[];
  knots: readonly Knot[];
};

const chicagoCreel = ["FINAL_CHICAGO_CREEL_2023", "FINAL_CHICAGO_CREEL_2024"];
const montrose = [...chicagoCreel, "FINAL_CHICAGO_MONTROSE_2026"];
const frankfortCreel = ["FINAL_FRANKFORT_CREEL"];
const charlevoixCreel = ["FINAL_CHARLEVOIX_CREEL"];

const northMichiganLakeTroutClosed: PierCastV3PairCalibration["closedWindows"] = [{
  startMonthDay: "10-01",
  endMonthDay: "12-31",
  reasonCode: "species_regulation_closed",
  evidenceIds: ["FINAL_MI_REGULATIONS"],
}];
const chicagoPerchClosed: PierCastV3PairCalibration["closedWindows"] = [{
  startMonthDay: "05-01",
  endMonthDay: "06-15",
  reasonCode: "species_regulation_closed",
  evidenceIds: ["FINAL_IL_REGULATIONS"],
}];

function mode(id: string, strength: number, evidenceIds: readonly string[], ...knots: Knot[]): Mode {
  return { id, strength, evidenceIds, knots };
}

function target(
  cityId: City,
  speciesId: PierCastSpeciesId,
  tier: AuditedPierTarget["tier"],
  modes: readonly Mode[],
  closedWindows?: AuditedPierTarget["closedWindows"],
): AuditedPierTarget {
  const thermalCurveId = getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) throw new Error(`Missing pier thermal curve for ${speciesId}`);
  return {
    speciesId,
    tier,
    ...(closedWindows ? { closedWindows } : {}),
    modes: modes.map(({ id, strength, evidenceIds, knots }) => ({
      modeCalibrationId: `${cityId}__${speciesId}__${id}__pier_audit_2026_12`,
      modeId: id,
      modeName: id.replaceAll("_", " "),
      evidenceGrade: "B",
      fisheryStrength: strength,
      availabilityKnots: knots.map(([monthDay, availability]) => ({ monthDay, availability })),
      thermalCurveId,
      fisheryEvidenceIds: evidenceIds,
      limitations: [
        "Dates interpolate pedestrian or pier/dock creel months and named-structure reports.",
        "Nearshore surface temperature may differ from harbor, channel, and fishing-depth temperatures.",
      ],
      promotionEligible: false,
    })),
  };
}

const targetsByCity: Readonly<Record<City, readonly AuditedPierTarget[]>> = {
  chicago_il: [
    target("chicago_il", "coho_salmon", "primary", [
      mode("spring_montrose", 9.2, montrose,
        ["01-23", 0], ["02-19", 0.32], ["03-18", 0.77], ["04-15", 1], ["05-10", 0.76], ["06-08", 0.23], ["06-29", 0]),
      mode("fall_harbor", 7.1, [...montrose, "FINAL_CHICAGO_SEPTEMBER_2026"],
        ["08-18", 0], ["09-06", 0.48], ["09-30", 1], ["10-25", 0.76], ["11-20", 0.31], ["12-08", 0]),
    ]),
    target("chicago_il", "chinook_salmon", "primary", [
      mode("fall_harbor", 8.0, [...montrose, "FINAL_CHICAGO_JULY_2026", "FINAL_CHICAGO_SEPTEMBER_2026"],
        ["07-05", 0], ["07-24", 0.12], ["08-17", 0.30], ["09-09", 0.77], ["09-25", 1], ["10-15", 0.75], ["11-09", 0.21], ["11-28", 0]),
    ]),
    target("chicago_il", "steelhead", "primary", [
      mode("spring_montrose", 5.5, montrose,
        ["02-18", 0], ["03-16", 0.58], ["04-15", 1], ["05-15", 0.56], ["06-08", 0]),
      mode("summer_cold_water", 4, montrose,
        ["06-08", 0], ["06-29", 0.51], ["07-21", 1], ["08-16", 0.67], ["09-04", 0]),
      mode("fall_harbor", 6.4, [...montrose, "FINAL_CHICAGO_SEPTEMBER_2026", "FINAL_CHICAGO_HARBOR_TROUT_2026"],
        ["08-20", 0], ["09-13", 0.69], ["10-01", 1], ["11-03", 0.79], ["12-05", 0.47], ["01-08", 0]),
    ]),
    target("chicago_il", "brown_trout", "primary", [
      mode("spring_montrose", 6.3, montrose,
        ["02-17", 0], ["03-14", 0.61], ["04-19", 1], ["05-19", 0.63], ["06-19", 0.24], ["07-14", 0]),
      mode("fall_and_winter_harbor", 6.1, [...montrose, "FINAL_CHICAGO_HARBOR_TROUT_2026", "FINAL_CHICAGO_FEBRUARY_2026"],
        ["01-14", 0.44], ["02-16", 0.29], ["03-03", 0], ["09-08", 0], ["10-11", 0.58], ["11-18", 1], ["12-08", 0.85]),
    ]),
    target("chicago_il", "lake_trout", "secondary", [
      mode("cold_water_shore", 4, ["FINAL_IL_REGULATIONS", "FINAL_CHICAGO_WINTER_LAKERS", "FINAL_CHICAGO_MARCH_2025", "FINAL_CHICAGO_DECEMBER_2026"],
        ["01-18", 1], ["02-20", 0.94], ["03-17", 0.64], ["04-16", 0.22], ["05-06", 0], ["10-29", 0], ["11-23", 0.47], ["12-18", 0.85]),
    ]),
    target("chicago_il", "yellow_perch", "primary", [
      mode("late_fall_and_winter_navy_pier", 8.5, [...chicagoCreel, "FINAL_CHICAGO_WINTER_PERCH", "FINAL_CHICAGO_FEBRUARY_2026"],
        ["01-05", 0.92], ["02-10", 0.72], ["03-09", 0.45], ["04-20", 0.30], ["04-30", 0], ["10-22", 0], ["11-22", 0.86], ["12-12", 1]),
      mode("summer_montrose", 8.2, montrose,
        ["06-16", 0.93], ["06-27", 1], ["07-20", 0.72], ["08-25", 0.45], ["09-27", 0.22], ["10-16", 0]),
    ], chicagoPerchClosed),
    target("chicago_il", "smallmouth_bass", "primary", [
      mode("warm_montrose_rocks", 6.9, [...montrose, "FINAL_CHICAGO_MONTROSE_SUMMER"],
        ["04-19", 0], ["05-20", 0.57], ["06-21", 0.94], ["07-19", 1], ["08-23", 0.92], ["09-27", 0.68], ["10-25", 0.28], ["11-13", 0]),
    ]),
    target("chicago_il", "freshwater_drum", "secondary", [
      mode("warm_montrose", 5.4, [...montrose, "FINAL_CHICAGO_MONTROSE_SUMMER"],
        ["04-29", 0], ["05-26", 0.47], ["06-27", 0.87], ["07-19", 1], ["08-24", 0.85], ["09-26", 0.50], ["10-20", 0]),
    ]),
    target("chicago_il", "northern_pike", "secondary", [
      mode("summer_harbor", 3.8, montrose,
        ["05-01", 0], ["06-02", 0.51], ["07-19", 1], ["08-29", 0.72], ["09-28", 0.36], ["10-22", 0]),
    ]),
    target("chicago_il", "largemouth_bass", "secondary", [
      mode("sheltered_harbor", 3.9, ["FINAL_CHICAGO_MONTROSE_SUMMER", "FINAL_CHICAGO_HARBOR_TROUT_2026"],
        ["05-05", 0], ["06-04", 0.57], ["07-20", 1], ["08-30", 0.87], ["09-30", 0.55], ["10-26", 0]),
    ]),
  ],
  frankfort_elberta_mi: [
    target("frankfort_elberta_mi", "chinook_salmon", "primary", [
      mode("spring_breakwall", 4.7, [...frankfortCreel, "FINAL_FRANKFORT_MAY_2026"],
        ["04-13", 0], ["05-03", 0.54], ["05-22", 1], ["06-04", 0.50], ["06-13", 0]),
      mode("summer_cold_water", 4, [...frankfortCreel, "FINAL_FRANKFORT_JUNE_2026"],
        ["05-28", 0], ["06-10", 0.88], ["06-25", 0.69], ["07-18", 1], ["08-09", 0.68], ["08-27", 0]),
      mode("fall_breakwall", 8.9, [...frankfortCreel, "FINAL_FRANKFORT_AUGUST_2026", "FINAL_FRANKFORT_SEPTEMBER_2026", "FINAL_FRANKFORT_OCTOBER_2026"],
        ["08-05", 0], ["08-20", 0.50], ["08-29", 0.82], ["09-13", 1], ["09-30", 0.94], ["10-14", 0.53], ["10-30", 0.26], ["11-15", 0]),
    ]),
    target("frankfort_elberta_mi", "coho_salmon", "primary", [
      mode("spring_breakwall", 3.8, frankfortCreel,
        ["03-23", 0], ["04-18", 1], ["05-09", 0.32], ["05-25", 0]),
      mode("fall_breakwall", 8.1, [...frankfortCreel, "FINAL_FRANKFORT_SEPTEMBER_2026", "FINAL_FRANKFORT_OCTOBER_2026"],
        ["08-04", 0], ["08-24", 0.52], ["09-17", 0.89], ["10-02", 1], ["10-19", 0.76], ["11-07", 0.32], ["11-24", 0]),
    ]),
    target("frankfort_elberta_mi", "steelhead", "primary", [
      mode("spring_breakwall", 8, [...frankfortCreel, "FINAL_FRANKFORT_MARCH_2025"],
        ["02-15", 0], ["03-20", 0.60], ["04-13", 1], ["05-14", 0.71], ["06-13", 0.29], ["06-28", 0]),
      mode("summer_cold_water", 4.2, frankfortCreel,
        ["06-16", 0], ["07-12", 0.88], ["07-27", 1], ["08-26", 0.43], ["09-10", 0]),
      mode("fall_breakwall", 8.2, [...frankfortCreel, "FINAL_FRANKFORT_OCTOBER_2026", "FINAL_FRANKFORT_NOVEMBER_2023"],
        ["09-01", 0], ["09-24", 0.52], ["10-20", 1], ["11-10", 0.83], ["12-08", 0.43], ["01-06", 0]),
    ]),
    target("frankfort_elberta_mi", "brown_trout", "primary", [
      mode("spring_breakwall", 8, [...frankfortCreel, "FINAL_FRANKFORT_MARCH_2025", "FINAL_FRANKFORT_JUNE_2025"],
        ["02-12", 0], ["03-15", 0.55], ["04-17", 1], ["05-15", 0.73], ["06-13", 0.32], ["07-02", 0]),
      mode("late_summer_and_fall_breakwall", 4.4, frankfortCreel,
        ["06-22", 0], ["07-19", 0.65], ["08-17", 1], ["09-14", 0.66], ["10-10", 0.73], ["11-08", 0]),
    ]),
    target("frankfort_elberta_mi", "lake_trout", "secondary", [
      mode("spring_breakwall", 5.6, [...frankfortCreel, "FINAL_MI_REGULATIONS"],
        ["02-20", 0], ["03-22", 0.48], ["04-24", 1], ["05-18", 0.85], ["06-10", 0.52], ["06-28", 0]),
      mode("winter_open_water", 3.2, frankfortCreel,
        ["01-01", 0.46], ["01-20", 0.80], ["02-19", 1], ["03-18", 0.63], ["04-07", 0], ["12-31", 0.46]),
      mode("early_fall_cold_water", 3.9, frankfortCreel,
        ["07-19", 0], ["08-10", 0.54], ["09-12", 1], ["09-30", 0.78], ["10-18", 0]),
    ], northMichiganLakeTroutClosed),
    target("frankfort_elberta_mi", "round_whitefish", "secondary", [
      mode("late_fall_menominee", 3.9, [...frankfortCreel, "FINAL_FRANKFORT_MENOMINEE", "FINAL_NORTH_MI_MENOMINEE"],
        ["09-15", 0], ["10-08", 0.70], ["10-28", 1], ["11-14", 0.76], ["11-30", 0.42], ["12-14", 0]),
    ]),
    target("frankfort_elberta_mi", "smallmouth_bass", "secondary", [
      mode("warm_breakwall", 3.9, frankfortCreel,
        ["05-14", 0], ["06-16", 0.58], ["08-10", 1], ["09-12", 0.76], ["10-10", 0.40], ["10-30", 0]),
    ]),
    target("frankfort_elberta_mi", "northern_pike", "secondary", [
      mode("breakwall_and_harbor", 3.8, [...frankfortCreel, "FINAL_FRANKFORT_PIKE_2014"],
        ["03-21", 0], ["04-20", 0.69], ["05-12", 0.81], ["06-12", 0.43], ["07-12", 0.48], ["08-28", 1], ["09-27", 0.82], ["10-24", 0.30], ["11-08", 0]),
    ]),
    target("frankfort_elberta_mi", "freshwater_drum", "secondary", [
      mode("warm_breakwall", 3.8, [...frankfortCreel, "FINAL_FRANKFORT_JULY_2026"],
        ["05-05", 0], ["06-08", 0.53], ["07-14", 1], ["08-18", 0.83], ["09-18", 0.35], ["10-04", 0]),
    ]),
  ],
  charlevoix_mi: [
    target("charlevoix_mi", "smallmouth_bass", "primary", [
      mode("pine_river_channel", 7.5, [...charlevoixCreel, "FINAL_CHARLEVOIX_JUNE_2026", "FINAL_CHARLEVOIX_AUGUST_2025", "FINAL_CHARLEVOIX_OCTOBER_2026"],
        ["04-25", 0], ["05-22", 0.49], ["06-18", 0.79], ["07-25", 1], ["08-30", 0.99], ["09-24", 0.81], ["10-16", 0.57], ["11-09", 0]),
    ]),
    target("charlevoix_mi", "walleye", "primary", [
      mode("spring_channel", 6.2, [...charlevoixCreel, "FINAL_CHARLEVOIX_APRIL_2024", "FINAL_CHARLEVOIX_JUNE_2026"],
        ["04-30", 0], ["05-12", 0.65], ["05-25", 1], ["06-19", 0.85], ["07-13", 0.37], ["07-31", 0]),
      mode("summer_low_light_channel", 5.5, charlevoixCreel,
        ["06-21", 0], ["07-14", 0.58], ["08-12", 1], ["09-08", 0.44], ["09-27", 0]),
    ]),
    target("charlevoix_mi", "yellow_perch", "secondary", [
      mode("late_spring_and_summer_channel", 4.8, charlevoixCreel,
        ["04-27", 0], ["05-22", 0.56], ["06-20", 1], ["07-24", 0.86], ["08-25", 0.59], ["09-20", 0.25], ["10-09", 0]),
    ]),
    target("charlevoix_mi", "freshwater_drum", "secondary", [
      mode("summer_channel", 4.7, charlevoixCreel,
        ["05-18", 0], ["06-16", 0.63], ["07-25", 1], ["08-25", 0.75], ["09-22", 0]),
    ]),
    target("charlevoix_mi", "lake_trout", "secondary", [
      mode("spring_channel_and_pier", 5.4, [...charlevoixCreel, "FINAL_CHARLEVOIX_APRIL_2024", "FINAL_CHARLEVOIX_JUNE_2026"],
        ["03-15", 0], ["04-20", 0.51], ["05-23", 1], ["06-16", 0.79], ["07-07", 0.32], ["07-24", 0]),
    ], northMichiganLakeTroutClosed),
    target("charlevoix_mi", "chinook_salmon", "secondary", [
      mode("summer_cold_water", 3.5, charlevoixCreel,
        ["05-30", 0], ["06-17", 0.58], ["07-19", 0.42], ["08-11", 0.67], ["08-30", 0]),
      mode("fall_channel", 5.5, charlevoixCreel,
        ["08-06", 0], ["08-28", 0.49], ["09-21", 1], ["10-10", 0.59], ["10-30", 0]),
    ]),
    target("charlevoix_mi", "steelhead", "secondary", [
      mode("spring_and_cold_water_pulses", 3.9, charlevoixCreel,
        ["04-16", 0], ["05-19", 0.51], ["06-17", 0.78], ["07-23", 1], ["08-20", 0.81], ["09-19", 0.40], ["10-26", 0]),
    ]),
  ],
};

export function getFinalLakeMichiganPierTargets(cityId: string): readonly AuditedPierTarget[] | null {
  return Object.hasOwn(targetsByCity, cityId) ? targetsByCity[cityId as City] : null;
}
