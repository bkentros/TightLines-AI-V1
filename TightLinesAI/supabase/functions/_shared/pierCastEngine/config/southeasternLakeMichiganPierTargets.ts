import type { PierCastStructureRead } from "../../../../../lib/pierCastContracts.ts";
import type { PierCastSpeciesId } from "../types.ts";
import type { AuditedPierTarget } from "./pierTargetAudit.ts";
import {
  getPierCastV3PairCalibration,
  getPierCastV3TemperatureCurve,
  type PierCastV3OpportunityMode,
} from "./v3Calibration.ts";

type City = "michigan_city_in" | "st_joseph_mi" | "south_haven_mi" | "holland_mi" | "grand_haven_mi";
type Tier = AuditedPierTarget["tier"];
type Knot = readonly [monthDay: string, availability: number];
type Review = {
  id: string;
  strength: number;
  evidence: readonly string[];
  knots: readonly Knot[];
};

const michiganInventory = ["SLM_MI_PIER_INVENTORY", "SLM_MI_CREEL"];
const hollandWhitefish = [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"];
const indianaPier = ["SLM_IN_SHORE_GUIDE", "SLM_IN_WEEKLY"];
const springCoho = ["SLM_IN_COHO", "SLM_IN_SHORE_GUIDE"];

function mode(id: string, strength: number, evidence: readonly string[], ...knots: Knot[]): Review {
  return { id, strength, evidence, knots };
}

function target(
  cityId: City,
  speciesId: PierCastSpeciesId,
  tier: Tier,
  ...reviews: Review[]
): AuditedPierTarget {
  const base = getPierCastV3PairCalibration(cityId, speciesId);
  // With no replacement curve, keep the effective app calibration, including
  // existing Chinook summer and fall corrections.
  if (!reviews.length) {
    if (!base) throw new Error(`Missing pier calibration for ${cityId}/${speciesId}`);
    return { speciesId, tier };
  }
  const thermalCurveId = getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) throw new Error(`Missing pier thermal curve for ${speciesId}`);
  const modes = reviews.map((review): PierCastV3OpportunityMode => ({
    modeCalibrationId: `${cityId}__${speciesId}__${review.id}__southeastern_lm_piers_v1`,
    modeId: review.id,
    modeName: review.id.replaceAll("_", " "),
    evidenceGrade: "B",
    fisheryStrength: review.strength,
    availabilityKnots: review.knots.map(([monthDay, availability]) => ({ monthDay, availability })),
    thermalCurveId,
    fisheryEvidenceIds: review.evidence,
    limitations: [
      "Season dates interpolate monthly creel and dated public pier or immediate harbor-edge evidence.",
      "Modeled nearshore surface temperature can differ from harbor and fishing-depth temperatures.",
    ],
    promotionEligible: false,
  }));
  return { speciesId, tier, modes, closedWindows: base?.closedWindows };
}

const targetsByCity: Readonly<Record<City, readonly AuditedPierTarget[]>> = {
  michigan_city_in: [
    target("michigan_city_in", "chinook_salmon", "primary",
      mode("spring_nearshore_transient", 4.07, indianaPier,
        ["04-15", 0], ["05-05", 0.53], ["05-20", 1], ["06-01", 0]),
      mode("summer_coldwater_access", 3.8, indianaPier,
        ["07-10", 0], ["07-24", 0.60], ["08-07", 1], ["08-24", 0.43], ["09-05", 0]),
      mode("fall_harbor_staging", 7.4, [...indianaPier, "SLM_IN_FALL_PIER"],
        ["08-06", 0], ["08-24", 0.48], ["09-08", 1], ["09-20", 0.91], ["10-07", 0.54], ["10-24", 0.27], ["11-10", 0])),
    target("michigan_city_in", "coho_salmon", "primary",
      mode("spring_nearshore", 8.7, springCoho,
        ["01-28", 0], ["02-16", 0.22], ["03-05", 0.74], ["03-24", 1], ["04-15", 0.81], ["05-10", 0.32], ["05-30", 0]),
      mode("fall_harbor_return", 6.54, [...springCoho, "SLM_IN_WEEKLY"],
        ["08-26", 0], ["09-15", 0.41], ["10-06", 1], ["10-25", 0.64], ["11-15", 0.22], ["11-29", 0])),
    target("michigan_city_in", "steelhead", "primary",
      mode("winter_spring_pier", 7.75, indianaPier,
        ["01-10", 0.59], ["02-12", 0.81], ["03-15", 1], ["04-10", 0.61], ["05-10", 0.15], ["05-26", 0], ["12-05", 0], ["12-27", 0.57]),
      mode("summer_skamania_pier", 8.5, [...indianaPier, "SLM_IN_SKAMANIA_PIER"],
        ["06-04", 0], ["06-18", 0.58], ["07-07", 1], ["07-24", 0.87], ["08-14", 0.48], ["09-03", 0]),
      mode("late_fall_winter_pier", 7.75, indianaPier,
        ["01-03", 0.70], ["02-05", 0], ["10-09", 0], ["10-26", 0.50], ["11-19", 0.89], ["12-16", 1])),
    target("michigan_city_in", "lake_whitefish", "primary",
      mode("cold_season_pier", 6.2, ["SLM_IN_WHITEFISH_PIER", "SLM_IN_WHITEFISH_WINTER", "SLM_IN_WEEKLY", "SLM_MC_NOV_REPORT"],
        ["01-10", 0.78], ["02-20", 0.81], ["03-21", 0.69], ["04-18", 0.38], ["05-09", 0], ["10-14", 0], ["11-06", 0.38], ["11-27", 1], ["12-16", 0.95])),
    target("michigan_city_in", "yellow_perch", "secondary",
      mode("summer_pier_schooling", 5.8, indianaPier,
        ["05-20", 0], ["06-09", 0.50], ["07-13", 1], ["08-12", 0.83], ["09-09", 0.53], ["10-03", 0])),
    target("michigan_city_in", "brown_trout", "secondary",
      mode("spring_nearshore", 6, springCoho,
        ["01-17", 0.30], ["02-20", 0.55], ["03-23", 1], ["04-16", 0.75], ["05-13", 0.38], ["06-08", 0], ["11-18", 0], ["12-12", 0.22]),
      mode("fall_harbor", 4.6, indianaPier,
        ["09-14", 0], ["10-07", 0.36], ["11-08", 0.86], ["12-04", 0.72], ["12-31", 0])),
    target("michigan_city_in", "lake_trout", "secondary",
      mode("fall_inshore_spawn", 4.4, ["SLM_IN_LAKE_TROUT_PIER", "SLM_MC_NOV_REPORT", "SLM_IN_WEEKLY"],
        ["01-16", 0.18], ["02-02", 0], ["10-06", 0], ["10-27", 0.42], ["11-24", 1], ["12-18", 0.82])),
    target("michigan_city_in", "smallmouth_bass", "secondary"),
    target("michigan_city_in", "largemouth_bass", "secondary"),
  ],
  st_joseph_mi: [
    target("st_joseph_mi", "chinook_salmon", "primary"),
    target("st_joseph_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 8.6, ["SLM_MI_PIER_INVENTORY", "SLM_STJ_SPRING_PIER", "SLM_MI_APRIL_2022"],
        ["02-09", 0], ["03-02", 0.49], ["03-23", 1], ["04-15", 0.90], ["05-08", 0.37], ["05-29", 0]),
      mode("fall_harbor_return", 6.47, ["SLM_MI_SEP16", "SLM_MI_SEP23", "SLM_MI_OCT28"],
        ["08-29", 0], ["09-16", 0.76], ["09-25", 1], ["10-12", 0.59], ["11-03", 0.32], ["11-22", 0])),
    target("st_joseph_mi", "steelhead", "primary",
      mode("winter_spring_pier", 7.12, ["SLM_STJ_COUNTY_PIER", "SLM_MI_ROADMAP"],
        ["01-09", 0.50], ["02-15", 0.72], ["03-21", 1], ["04-15", 0.82], ["05-10", 0.34], ["05-28", 0], ["11-30", 0], ["12-17", 0.43]),
      mode("summer_skamania_pier", 7.8, ["SLM_MI_JUNE3", "SLM_MI_JUNE17", "SLM_MI_JUNE15_2022"],
        ["05-24", 0], ["06-10", 0.71], ["06-25", 1], ["07-18", 0.89], ["08-09", 0.46], ["08-30", 0]),
      mode("fall_pier", 6.5, ["SLM_STJ_COUNTY_PIER", "SLM_MI_SEP30", "SLM_MI_OCT28"],
        ["09-07", 0], ["09-29", 0.40], ["10-29", 0.88], ["11-12", 1], ["12-10", 0.70], ["01-08", 0])),
    target("st_joseph_mi", "brown_trout", "primary",
      mode("spring_nearshore", 6.5, ["SLM_MI_PIER_INVENTORY", "SLM_STJ_COUNTY_PIER", "SLM_STJ_SPRING_PIER"],
        ["01-16", 0.27], ["02-21", 0.53], ["03-23", 1], ["04-15", 0.90], ["05-14", 0.40], ["06-06", 0], ["11-18", 0], ["12-11", 0.24]),
      mode("fall_harbor", 4.96, ["SLM_STJ_COUNTY_PIER", "SLM_MI_ROADMAP"],
        ["09-24", 0], ["10-20", 0.51], ["11-10", 0.86], ["12-05", 0.53], ["12-29", 0])),
    target("st_joseph_mi", "freshwater_drum", "primary",
      mode("warm_season_pier", 6.8, ["SLM_MI_MAY6", "SLM_MI_JUNE10", "SLM_MI_JUNE17", "SLM_MI_AUG12"],
        ["04-14", 0], ["05-06", 0.55], ["06-14", 1], ["07-13", 0.87], ["08-15", 0.66], ["09-17", 0.29], ["10-10", 0])),
    target("st_joseph_mi", "channel_catfish", "secondary",
      mode("warm_season_channel", 5.3, ["SLM_STJ_SPRING_PIER", "SLM_MI_MAY18_2022", "SLM_MI_JUNE15_2022", "SLM_MI_AUG12"],
        ["03-12", 0], ["04-19", 0.33], ["05-19", 0.82], ["06-21", 1], ["07-23", 0.76], ["08-19", 0.58], ["09-24", 0.22], ["10-12", 0])),
    target("st_joseph_mi", "yellow_perch", "secondary",
      mode("summer_pier_schooling", 5.4, ["SLM_MI_PIER_INVENTORY", "SLM_STJ_COUNTY_PIER", "SLM_MI_ROADMAP"],
        ["05-19", 0], ["06-15", 0.47], ["07-20", 1], ["08-18", 0.76], ["09-16", 0.46], ["10-14", 0])),
    target("st_joseph_mi", "lake_whitefish", "primary",
      mode("spring_coldwater_pier", 3.9, ["SLM_MI_PIER_INVENTORY", "SLM_WHITEFISH_MAR_2024", "SLM_WHITEFISH_MAR_2026"],
        ["02-11", 0], ["03-04", 0.60], ["03-21", 1], ["04-15", 0.52], ["05-09", 0]),
      mode("late_fall_pier", 6.1, ["SLM_MI_PIER_INVENTORY", "SLM_WHITEFISH_OCT_2024", "SLM_WHITEFISH_NOV_2022", "SLM_WHITEFISH_PIER_ANGLER"],
        ["01-04", 0.48], ["01-24", 0.21], ["02-09", 0], ["10-06", 0], ["10-26", 0.49], ["11-17", 0.86],
        ["11-29", 1], ["12-12", 0.89], ["12-24", 0.64])),
    target("st_joseph_mi", "lake_trout", "primary",
      mode("spring_coldwater_pier", 5.0, ["SLM_MI_PIER_INVENTORY", "SLM_MI_ROADMAP", "SLM_STJ_COLDWATER_LOCAL"],
        ["01-20", 0], ["02-12", 0.35], ["03-10", 0.72], ["03-28", 1], ["04-23", 0.75], ["05-12", 0.30], ["05-31", 0]),
      mode("fall_winter_pier", 6.4, ["SLM_MI_PIER_INVENTORY", "SLM_STJ_LAKE_TROUT_NOV_2026", "SLM_STJ_COLDWATER_LOCAL", "SLM_MI_LAKE_TROUT"],
        ["01-08", 0.48], ["02-02", 0.42], ["02-28", 0.36], ["03-23", 0], ["09-26", 0], ["10-20", 0.52],
        ["11-13", 0.88], ["11-22", 1], ["12-01", 0.55], ["12-20", 0.51])),
  ],
  south_haven_mi: [
    target("south_haven_mi", "chinook_salmon", "primary"),
    target("south_haven_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 7.8, michiganInventory,
        ["02-24", 0], ["03-21", 0.56], ["04-15", 1], ["05-08", 0.62], ["06-01", 0]),
      mode("fall_harbor_return", 5.9, [...michiganInventory, "SLM_MI_SEP23"],
        ["08-27", 0], ["09-11", 0.50], ["09-24", 1], ["10-12", 0.62], ["11-05", 0.28], ["11-21", 0])),
    target("south_haven_mi", "steelhead", "primary",
      mode("spring_pier", 6.62, michiganInventory,
        ["02-28", 0], ["03-23", 0.52], ["04-13", 1], ["05-08", 0.59], ["05-30", 0]),
      mode("summer_skamania_pier", 8.8, [...michiganInventory, "SLM_MI_JUNE3", "SLM_MI_JUNE17"],
        ["05-18", 0], ["06-04", 0.67], ["06-24", 1], ["07-16", 0.86], ["08-10", 0.56], ["09-02", 0]),
      mode("fall_pier", 7.86, [...michiganInventory, "SLM_MI_SEP30", "SLM_MI_OCT28"],
        ["08-29", 0], ["09-24", 0.59], ["10-19", 1], ["11-12", 0.67], ["12-02", 0.30], ["12-23", 0])),
    target("south_haven_mi", "brown_trout", "primary",
      mode("spring_nearshore", 6.5, michiganInventory,
        ["02-15", 0], ["03-10", 0.54], ["04-12", 1], ["05-07", 0.64], ["06-12", 0.20], ["06-27", 0]),
      mode("fall_harbor", 4.96, michiganInventory,
        ["09-03", 0], ["09-27", 0.40], ["10-22", 0.94], ["11-13", 0.67], ["12-07", 0.28], ["12-24", 0])),
    target("south_haven_mi", "freshwater_drum", "primary",
      mode("warm_season_pier", 6.5, ["SLM_MI_CREEL", "SLM_MI_JUNE3", "SLM_MI_JUNE10", "SLM_MI_JUNE22_2022", "SLM_MI_AUG12"],
        ["04-18", 0], ["05-17", 0.45], ["06-17", 1], ["07-20", 0.89], ["08-18", 0.70], ["09-22", 0.37], ["10-24", 0])),
    target("south_haven_mi", "yellow_perch", "secondary",
      mode("spring_pier_schooling", 3.8, michiganInventory,
        ["03-26", 0], ["04-19", 0.90], ["05-08", 0.56], ["05-29", 0]),
      mode("summer_pier_schooling", 5.4, michiganInventory,
        ["05-28", 0], ["06-22", 0.54], ["07-23", 1], ["08-20", 0.81], ["09-17", 0.50], ["10-18", 0])),
    target("south_haven_mi", "walleye", "secondary",
      mode("spring_low_light", 4.3, [...michiganInventory, "SLM_MI_JUNE10"],
        ["03-23", 0], ["04-22", 0.67], ["05-18", 1], ["06-15", 0.44], ["07-04", 0]),
      mode("fall_low_light", 3.7, michiganInventory,
        ["07-22", 0], ["08-21", 0.53], ["09-24", 1], ["10-15", 0.62], ["11-03", 0])),
    target("south_haven_mi", "lake_trout", "primary",
      mode("spring_coldwater_pier", 4.3, [...michiganInventory, "SLM_MI_ROADMAP"],
        ["02-19", 0], ["03-17", 0.42], ["04-05", 0.64], ["04-30", 1], ["05-19", 0.59], ["06-08", 0]),
      mode("fall_winter_pier", 5.7, [...michiganInventory, "SLM_MI_ROADMAP", "SLM_MI_LAKE_TROUT"],
        ["01-08", 0.49], ["02-05", 0.39], ["02-28", 0.32], ["03-20", 0], ["09-13", 0], ["10-02", 0.55],
        ["10-25", 1], ["11-10", 0.91], ["12-01", 0.63], ["12-19", 0.55])),
    target("south_haven_mi", "lake_whitefish", "primary",
      mode("spring_coldwater_pier", 4.6, [...michiganInventory, "SLM_WHITEFISH_MAR_2024"],
        ["02-14", 0], ["03-07", 0.56], ["03-27", 0.85], ["04-11", 1], ["05-03", 0.54], ["05-24", 0]),
      mode("late_fall_pier", 6.4, [...michiganInventory, "SLM_WHITEFISH_OCT_2024", "SLM_WHITEFISH_NOV_2022", "SLM_WHITEFISH_PIER_ANGLER"],
        ["01-05", 0.42], ["01-25", 0.19], ["02-11", 0], ["09-27", 0], ["10-20", 0.60], ["11-08", 0.89],
        ["11-21", 1], ["12-05", 0.91], ["12-20", 0.65])),
    target("south_haven_mi", "round_whitefish", "secondary"),
    target("south_haven_mi", "channel_catfish", "secondary"),
    target("south_haven_mi", "smallmouth_bass", "secondary"),
    target("south_haven_mi", "largemouth_bass", "secondary",
      mode("summer_harbor_cover", 3.9, [...michiganInventory, "SLM_MI_MANAGEMENT_INVENTORY"],
        ["05-30", 0], ["06-27", 0.59], ["07-29", 1], ["08-23", 0.84], ["09-21", 0.32], ["10-08", 0])),
    target("south_haven_mi", "northern_pike", "secondary",
      mode("spring_harbor", 4.8, ["SLM_MI_CREEL"],
        ["03-13", 0], ["04-12", 0.69], ["05-05", 1], ["06-11", 0.59], ["07-14", 0.26], ["08-04", 0]),
      mode("fall_harbor", 4.5, ["SLM_MI_CREEL"],
        ["08-15", 0], ["09-12", 0.72], ["10-04", 1], ["10-24", 0.49], ["11-14", 0])),
  ],
  holland_mi: [
    target("holland_mi", "chinook_salmon", "primary"),
    target("holland_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 7, [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"],
        ["03-04", 0], ["03-27", 0.49], ["04-22", 1], ["05-14", 0.68], ["06-10", 0.33], ["06-28", 0]),
      mode("fall_harbor_return", 5.32, michiganInventory,
        ["08-31", 0], ["09-22", 0.61], ["10-10", 1], ["10-28", 0.65], ["11-24", 0])),
    target("holland_mi", "steelhead", "primary",
      mode("spring_pier", 5.91, [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"],
        ["03-03", 0], ["03-26", 0.52], ["04-25", 1], ["05-23", 0.59], ["06-12", 0]),
      mode("summer_pier", 7.3, [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"],
        ["06-03", 0], ["06-24", 0.54], ["07-19", 1], ["08-13", 0.71], ["09-07", 0]),
      mode("fall_harbor", 6.17, [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"],
        ["09-01", 0], ["09-25", 0.58], ["10-22", 1], ["11-17", 0.69], ["12-17", 0.25], ["01-02", 0])),
    target("holland_mi", "brown_trout", "primary",
      mode("spring_nearshore", 7.2, [...michiganInventory, "SLM_HOLLAND_PIER_GUIDE"],
        ["01-25", 0.21], ["03-01", 0.51], ["04-20", 1], ["05-17", 0.76], ["06-09", 0.40], ["07-02", 0], ["11-17", 0], ["12-10", 0.17]),
      mode("fall_harbor", 5.46, michiganInventory,
        ["08-18", 0], ["09-18", 0.49], ["10-22", 1], ["11-18", 0.67], ["12-10", 0.29], ["01-02", 0])),
    target("holland_mi", "yellow_perch", "primary",
      mode("summer_pier_schooling", 7.6, michiganInventory,
        ["04-08", 0], ["05-03", 0.41], ["06-17", 0.70], ["07-23", 1], ["08-19", 0.82], ["09-15", 0.42], ["10-18", 0])),
    target("holland_mi", "lake_whitefish", "secondary",
      mode("spring_coldwater_pier", 3.16, hollandWhitefish,
        ["02-26", 0], ["03-23", 0.63], ["04-17", 1], ["05-11", 0.41], ["05-28", 0]),
      mode("late_fall_pier", 5.0, [...hollandWhitefish, "SLM_HOLLAND_WHITEFISH_CHANNEL"],
        ["01-13", 0.29], ["02-01", 0], ["09-21", 0], ["10-21", 0.62], ["11-17", 1], ["12-08", 0.79], ["12-23", 0.52])),
    target("holland_mi", "round_whitefish", "secondary",
      mode("spring_channel", 3.15, hollandWhitefish,
        ["02-25", 0], ["03-23", 0.60], ["04-14", 1], ["05-07", 0.38], ["05-25", 0]),
      mode("fall_channel", 3.7, hollandWhitefish,
        ["09-16", 0], ["10-05", 0.66], ["10-24", 1], ["11-17", 0.68], ["12-18", 0.23], ["01-04", 0])),
    target("holland_mi", "lake_trout", "primary",
      mode("spring_coldwater_pier", 3.9, ["SLM_MI_PIER_INVENTORY", "SLM_MI_ROADMAP", "SLM_HOLLAND_PARK_PLAN"],
        ["02-07", 0], ["03-12", 0.69], ["04-10", 1], ["05-05", 0.50], ["05-28", 0]),
      mode("fall_winter_pier", 5.6, ["SLM_MI_PIER_INVENTORY", "SLM_HOLLAND_PARK_PLAN", "SLM_HOLLAND_PIER_GUIDE", "SLM_COLDWATER_PIER_LAKERS"],
        ["01-08", 0.54], ["02-05", 0.44], ["02-28", 0.34], ["03-22", 0], ["09-26", 0], ["10-24", 0.57],
        ["11-17", 1], ["12-01", 0.65], ["12-22", 0.59])),
    target("holland_mi", "walleye", "secondary",
      mode("low_light_channel", 4.5, michiganInventory,
        ["04-05", 0], ["05-05", 0.43], ["06-12", 0.51], ["07-24", 0.89], ["08-15", 1], ["09-16", 0.73], ["10-17", 0.46], ["11-03", 0])),
    target("holland_mi", "freshwater_drum", "secondary"),
    target("holland_mi", "smallmouth_bass", "secondary"),
  ],
  grand_haven_mi: [
    target("grand_haven_mi", "chinook_salmon", "primary"),
    target("grand_haven_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 6.8, [...michiganInventory, "SLM_MI_MAY7_2025"],
        ["03-03", 0], ["03-29", 0.43], ["04-23", 1], ["05-19", 0.81], ["06-07", 0.28], ["06-24", 0]),
      mode("summer_coldwater_access", 4.3, ["SLM_MI_CREEL", "SLM_MI_AUG5"],
        ["06-22", 0], ["07-19", 0.58], ["08-08", 0.90], ["08-25", 0.60], ["09-05", 0]),
      mode("fall_harbor_staging", 8.8, ["SLM_MI_CREEL", "SLM_MI_SEP16", "SLM_MI_SEP30"],
        ["08-18", 0], ["09-03", 0.48], ["09-17", 1], ["10-02", 0.76], ["10-23", 0.44], ["11-12", 0.20], ["11-30", 0])),
    target("grand_haven_mi", "steelhead", "primary",
      mode("winter_spring_thermal_front", 7.1, michiganInventory,
        ["01-10", 0.42], ["02-16", 0.61], ["03-26", 1], ["04-20", 0.85], ["05-17", 0.47], ["06-05", 0], ["12-01", 0], ["12-22", 0.39]),
      mode("summer_thermal_break_or_upwelling", 8.8, ["SLM_MI_CREEL", "SLM_MI_JUNE10", "SLM_MI_AUG5", "SLM_MI_AUG12"],
        ["05-22", 0], ["06-12", 0.66], ["06-29", 1], ["07-19", 0.83], ["08-14", 0.47], ["08-30", 0]),
      mode("fall_pier", 7.9, ["SLM_MI_CREEL", "SLM_MI_OCT28", "SLM_MI_OCT25_2023"],
        ["09-03", 0], ["09-29", 0.38], ["10-24", 1], ["11-09", 0.94], ["12-09", 0.67], ["01-10", 0])),
    target("grand_haven_mi", "brown_trout", "primary"),
    target("grand_haven_mi", "yellow_perch", "primary"),
    target("grand_haven_mi", "largemouth_bass", "primary"),
    target("grand_haven_mi", "freshwater_drum", "primary"),
    target("grand_haven_mi", "smallmouth_bass", "secondary"),
    target("grand_haven_mi", "channel_catfish", "secondary"),
    target("grand_haven_mi", "white_perch", "secondary"),
    target("grand_haven_mi", "white_bass", "secondary"),
    target("grand_haven_mi", "walleye", "secondary",
      mode("low_light_channel", 4, michiganInventory,
        ["03-21", 0], ["04-25", 0.72], ["05-17", 0.89], ["06-22", 0.57], ["08-14", 1], ["09-17", 0.76], ["10-19", 0.39], ["11-05", 0])),
    target("grand_haven_mi", "lake_trout", "primary",
      mode("spring_coldwater_pier", 4.6, [...michiganInventory, "SLM_GH_SPECIES_CREEL"],
        ["02-19", 0], ["03-26", 0.61], ["04-18", 1], ["05-09", 0.62], ["06-01", 0]),
      mode("fall_winter_pier", 5.7, [...michiganInventory, "SLM_GH_SPECIES_CREEL", "SLM_COLDWATER_PIER_LAKERS"],
        ["01-07", 0.50], ["02-05", 0.42], ["02-28", 0.34], ["03-22", 0], ["09-22", 0], ["10-19", 0.65],
        ["11-15", 1], ["12-01", 0.63], ["12-20", 0.56])),
    target("grand_haven_mi", "lake_whitefish", "primary",
      mode("spring_coldwater_pier", 4.5, [...michiganInventory, "SLM_GH_SPECIES_CREEL"],
        ["02-26", 0], ["03-25", 0.55], ["04-19", 1], ["05-10", 0.57], ["05-30", 0]),
      mode("late_fall_pier", 6.3, [...michiganInventory, "SLM_GH_SPECIES_CREEL", "SLM_GH_NOVEMBER_HOOK_RULE", "SLM_WHITEFISH_TARGETED_CREEL"],
        ["01-07", 0.40], ["01-27", 0.19], ["02-12", 0], ["09-22", 0], ["10-18", 0.65], ["11-14", 1],
        ["12-03", 0.87], ["12-21", 0.63])),
    target("grand_haven_mi", "round_whitefish", "secondary",
      mode("spring_menominee", 3.8, ["SLM_MI_CREEL", "SLM_MI_APRIL_2022"],
        ["02-24", 0], ["03-21", 0.69], ["04-12", 1], ["05-08", 0.41], ["05-25", 0]),
      mode("fall_channel", 3.7, hollandWhitefish,
        ["09-15", 0], ["10-08", 0.60], ["10-27", 1], ["11-18", 0.68], ["12-16", 0.26], ["01-04", 0])),
  ],
};

export function getSoutheasternLakeMichiganPierTargets(cityId: string): readonly AuditedPierTarget[] | null {
  return Object.hasOwn(targetsByCity, cityId) ? targetsByCity[cityId as City] : null;
}

export function projectSoutheasternLakeMichiganPierStructures(
  cityId: string,
  structures: PierCastStructureRead[],
): PierCastStructureRead[] {
  if (cityId !== "grand_haven_mi") return structures;
  return structures.map((structure) => {
    if (structure.structureId === "grand_haven_north_pier") {
      return {
        ...structure,
        disposition: "unresolved",
        accessStatus: "reported_closed",
        accessRoute: null,
        liveAccessStatus: "reported_closed",
        limitation: "North Pier remains closed for construction. Reopening is expected in 2028. Check posted access.",
        accessEvidence: [{
          evidenceId: "SLM_MI_SEP30",
          authority: "Michigan Department of Natural Resources",
          title: "September 30, 2026 weekly fishing report",
          url: "https://content.govdelivery.com/accounts/MIDNR/bulletins/42d38b0",
          reviewedAt: "2026-12-09",
        }, ...structure.accessEvidence.filter(({ evidenceId }) => evidenceId !== "SLM_MI_SEP30")],
      };
    }
    if (structure.structureId !== "grand_haven_south_pier") return structure;
    return {
      ...structure,
      limitation: "Park hours and posted access apply. From November 1–30, fish with one single-pointed unweighted hook measuring ½ inch or less from point to shank.",
      accessEvidence: [...structure.accessEvidence.filter(({ evidenceId }) => evidenceId !== "SLM_GH_NOVEMBER_HOOK_RULE"), {
        evidenceId: "SLM_GH_NOVEMBER_HOOK_RULE",
        authority: "Michigan Department of Natural Resources",
        title: "2026 Michigan Fishing Regulations, Ottawa County special gear rule",
        url: "https://www.michigan.gov/dnr/things-to-do/fishing/fishing-regulations",
        reviewedAt: "2026-12-09",
      }],
    };
  });
}
