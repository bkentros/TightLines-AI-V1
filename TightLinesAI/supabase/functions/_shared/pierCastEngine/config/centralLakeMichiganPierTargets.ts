import type { PierCastStructureRead } from "../../../../../lib/pierCastContracts.ts";
import type { PierCastSpeciesId } from "../types.ts";
import type { AuditedPierTarget } from "./pierTargetAudit.ts";
import {
  getPierCastV3PairCalibration,
  getPierCastV3TemperatureCurve,
  type PierCastV3OpportunityMode,
} from "./v3Calibration.ts";

type City = "muskegon_mi" | "whitehall_mi" | "pentwater_mi" | "ludington_mi" | "manistee_mi";
type Knot = readonly [monthDay: string, availability: number];
type Review = {
  id: string;
  strength: number;
  evidence: readonly string[];
  knots: readonly Knot[];
};

const earlyCreel = ["CLM_CHICAGO_ALPENA_CREEL"];
const pentwaterCreel = ["CLM_PENTWATER_CREEL"];
const northCreel = ["CLM_REMAINING_CREEL"];

function mode(id: string, strength: number, evidence: readonly string[], ...knots: Knot[]): Review {
  return { id, strength, evidence, knots };
}

function target(
  cityId: City,
  speciesId: PierCastSpeciesId,
  tier: AuditedPierTarget["tier"],
  ...reviews: Review[]
): AuditedPierTarget {
  const base = getPierCastV3PairCalibration(cityId, speciesId);
  if (!reviews.length) {
    if (!base) throw new Error(`Missing pier calibration for ${cityId}/${speciesId}`);
    return { speciesId, tier };
  }
  const thermalCurveId = getPierCastV3TemperatureCurve(speciesId)?.curveId;
  if (!thermalCurveId) throw new Error(`Missing pier thermal curve for ${speciesId}`);
  const modes = reviews.map((review): PierCastV3OpportunityMode => ({
    modeCalibrationId: `${cityId}__${speciesId}__${review.id}__central_lm_piers_v1`,
    modeId: review.id,
    modeName: review.id.replaceAll("_", " "),
    evidenceGrade: "B",
    fisheryStrength: review.strength,
    availabilityKnots: review.knots.map(([monthDay, availability]) => ({ monthDay, availability })),
    thermalCurveId,
    fisheryEvidenceIds: review.evidence,
    limitations: [
      "Dates interpolate pier or dock creel by month and dated reports from covered fishing locations.",
      "Nearshore surface temperature may differ from channel water and fishing-depth temperature.",
    ],
    promotionEligible: false,
  }));
  return { speciesId, tier, modes, closedWindows: base?.closedWindows };
}

const targetsByCity: Readonly<Record<City, readonly AuditedPierTarget[]>> = {
  muskegon_mi: [
    target("muskegon_mi", "chinook_salmon", "primary"),
    target("muskegon_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 6.4, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["02-25", 0], ["03-22", 0.42], ["04-18", 1], ["05-14", 0.62], ["06-08", 0]),
      mode("fall_channel", 5.8, earlyCreel,
        ["08-22", 0], ["09-18", 0.68], ["10-02", 1], ["10-26", 0.62], ["11-21", 0.29], ["12-06", 0])),
    target("muskegon_mi", "steelhead", "primary",
      mode("spring_channel", 8, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["02-10", 0], ["03-10", 0.45], ["04-14", 1], ["05-10", 0.69], ["06-07", 0]),
      mode("fall_channel", 7.7, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["08-30", 0], ["09-26", 0.55], ["10-22", 1], ["11-16", 0.77], ["12-18", 0.34], ["01-08", 0])),
    target("muskegon_mi", "brown_trout", "primary",
      mode("spring_nearshore", 7, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["02-07", 0], ["03-14", 0.53], ["04-15", 1], ["05-11", 0.53], ["06-06", 0]),
      mode("fall_channel", 5.0, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["09-04", 0], ["10-01", 0.52], ["10-25", 1], ["11-22", 0.64], ["12-20", 0.23], ["01-10", 0])),
    target("muskegon_mi", "walleye", "primary",
      mode("spring_channel", 6.4, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["03-15", 0], ["04-09", 0.69], ["04-28", 1], ["05-19", 0.88], ["06-22", 0.42], ["07-09", 0]),
      mode("fall_channel", 5.4, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["08-14", 0], ["09-19", 0.65], ["10-11", 1], ["11-07", 0.58], ["11-29", 0])),
    target("muskegon_mi", "smallmouth_bass", "primary"),
    target("muskegon_mi", "largemouth_bass", "primary"),
    target("muskegon_mi", "freshwater_drum", "primary"),
    target("muskegon_mi", "yellow_perch", "secondary"),
    target("muskegon_mi", "channel_catfish", "secondary",
      mode("warm_channel", 6, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["04-17", 0], ["05-29", 0.53], ["07-12", 1], ["08-18", 0.80], ["09-20", 0.65], ["10-12", 0.72], ["11-08", 0])),
    target("muskegon_mi", "northern_pike", "secondary"),
    target("muskegon_mi", "white_perch", "secondary"),
    target("muskegon_mi", "lake_whitefish", "primary",
      mode("spring_channel", 3.5, [...earlyCreel, "CLM_CENTRAL_UNIT"],
        ["02-28", 0], ["03-26", 0.52], ["04-16", 1], ["05-08", 0.53], ["05-27", 0]),
      mode("late_fall_channel", 6.6, [...earlyCreel, "CLM_NOVEMBER_HOOK_RULE", "CLM_WHITEFISH_TARGETED_CREEL", "CLM_WHITEFISH_MUSKEGON_2026"],
        ["01-06", 0.43], ["01-24", 0.19], ["02-08", 0], ["09-24", 0], ["10-22", 0.61], ["11-14", 1],
        ["12-03", 0.90], ["12-20", 0.65])),
    target("muskegon_mi", "round_whitefish", "secondary",
      mode("spring_menominee", 4, [...earlyCreel, "CLM_APRIL_2022"],
        ["02-26", 0], ["03-25", 0.60], ["04-17", 1], ["05-08", 0.48], ["05-26", 0]),
      mode("late_fall_menominee", 3.5, earlyCreel,
        ["09-25", 0], ["10-13", 0.63], ["10-29", 1], ["11-18", 0.58], ["12-08", 0])),
    target("muskegon_mi", "lake_trout", "secondary",
      mode("spring_coldwater_pier", 3.8, earlyCreel,
        ["02-24", 0], ["03-25", 0.60], ["04-16", 1], ["05-10", 0.53], ["05-30", 0]),
      mode("fall_coldwater_pier", 3.4, [...earlyCreel, "CLM_HISTORICAL_LAKE_TROUT"],
        ["09-24", 0], ["10-16", 0.55], ["11-08", 1], ["12-01", 0.59], ["12-22", 0])),
  ],
  whitehall_mi: [
    target("whitehall_mi", "chinook_salmon", "primary"),
    target("whitehall_mi", "coho_salmon", "primary",
      mode("spring_channel", 5.6, earlyCreel,
        ["03-04", 0], ["03-31", 0.55], ["04-28", 1], ["05-21", 0.77], ["06-13", 0]),
      mode("fall_channel", 7.2, earlyCreel,
        ["08-25", 0], ["09-20", 0.63], ["10-11", 1], ["10-31", 0.76], ["11-24", 0])),
    target("whitehall_mi", "steelhead", "primary",
      mode("spring_channel", 8.6, earlyCreel,
        ["02-15", 0], ["03-16", 0.48], ["04-14", 1], ["05-12", 0.72], ["06-07", 0]),
      mode("summer_coldwater_access", 4.6, earlyCreel,
        ["06-03", 0], ["06-23", 0.61], ["07-13", 1], ["08-04", 0.59], ["08-30", 0]),
      mode("fall_channel", 8.3, earlyCreel,
        ["09-03", 0], ["09-29", 0.55], ["10-23", 1], ["11-18", 0.75], ["12-15", 0.33], ["01-05", 0])),
    target("whitehall_mi", "brown_trout", "primary",
      mode("spring_channel", 7.7, earlyCreel,
        ["02-25", 0], ["03-26", 0.57], ["04-25", 1], ["05-16", 0.86], ["06-10", 0.42], ["06-27", 0]),
      mode("fall_channel", 5.5, earlyCreel,
        ["09-04", 0], ["09-30", 0.56], ["10-20", 1], ["11-19", 0.65], ["12-12", 0.24], ["01-04", 0])),
    target("whitehall_mi", "yellow_perch", "primary"),
    target("whitehall_mi", "largemouth_bass", "primary"),
    target("whitehall_mi", "smallmouth_bass", "secondary"),
    target("whitehall_mi", "freshwater_drum", "secondary"),
    target("whitehall_mi", "channel_catfish", "secondary"),
    target("whitehall_mi", "northern_pike", "secondary"),
    target("whitehall_mi", "walleye", "secondary",
      mode("spring_channel", 5.6, [...earlyCreel, "CLM_MAY_2015", "CLM_WHITE_LAKE"],
        ["03-21", 0], ["04-11", 0.62], ["05-03", 1], ["05-27", 0.65], ["06-19", 0]),
      mode("summer_channel_low_light", 5.8, [...earlyCreel, "CLM_AUGUST_2018"],
        ["06-14", 0], ["07-04", 0.69], ["07-28", 1], ["08-24", 0.78], ["09-22", 0])),
    target("whitehall_mi", "lake_whitefish", "primary",
      mode("november_channel", 5.0, ["CLM_NOVEMBER_HOOK_RULE", "CLM_CHANNEL_WHITEFISH", "CLM_WHITEFISH_TARGETED_CREEL"],
        ["10-13", 0], ["10-30", 0.57], ["11-16", 1], ["12-03", 0.64], ["12-24", 0])),
    target("whitehall_mi", "lake_trout", "secondary",
      mode("spring_coldwater_pier", 3.6, earlyCreel,
        ["03-10", 0], ["03-31", 0.56], ["04-23", 1], ["05-20", 0.62], ["06-07", 0])),
  ],
  pentwater_mi: [
    target("pentwater_mi", "chinook_salmon", "primary"),
    target("pentwater_mi", "coho_salmon", "primary",
      mode("spring_nearshore", 6.6, pentwaterCreel,
        ["03-02", 0], ["03-27", 0.52], ["04-18", 1], ["05-12", 0.58], ["06-06", 0]),
      mode("fall_pier", 6.2, pentwaterCreel,
        ["08-23", 0], ["09-17", 0.66], ["10-02", 1], ["10-23", 0.73], ["11-17", 0.27], ["12-02", 0])),
    target("pentwater_mi", "steelhead", "primary",
      mode("spring_pier", 7, pentwaterCreel,
        ["02-25", 0], ["03-23", 0.60], ["04-16", 1], ["05-12", 0.67], ["06-02", 0]),
      mode("summer_coldwater_access", 4.3, pentwaterCreel,
        ["06-10", 0], ["06-27", 0.54], ["07-17", 1], ["08-07", 0.59], ["08-29", 0]),
      mode("fall_pier", 7.4, pentwaterCreel,
        ["09-04", 0], ["09-29", 0.61], ["10-22", 1], ["11-18", 0.71], ["12-13", 0.28], ["12-29", 0])),
    target("pentwater_mi", "brown_trout", "primary",
      mode("spring_nearshore", 7.3, pentwaterCreel,
        ["02-25", 0], ["03-25", 0.56], ["04-15", 1], ["05-09", 0.58], ["06-03", 0]),
      mode("fall_pier", 4.8, pentwaterCreel,
        ["09-13", 0], ["10-07", 0.63], ["10-28", 1], ["11-18", 0.58], ["12-12", 0])),
    target("pentwater_mi", "yellow_perch", "primary"),
    target("pentwater_mi", "smallmouth_bass", "primary"),
    target("pentwater_mi", "freshwater_drum", "secondary"),
    target("pentwater_mi", "walleye", "secondary",
      mode("spring_channel", 4.4, pentwaterCreel,
        ["03-12", 0], ["03-30", 0.59], ["04-18", 1], ["05-11", 0.59], ["06-02", 0]),
      mode("summer_channel", 3.7, pentwaterCreel,
        ["06-10", 0], ["06-28", 0.58], ["07-18", 1], ["08-11", 0.59], ["08-30", 0])),
  ],
  ludington_mi: [
    target("ludington_mi", "chinook_salmon", "primary"),
    target("ludington_mi", "steelhead", "primary",
      mode("spring_pier", 6.1, northCreel,
        ["02-21", 0], ["03-25", 0.64], ["04-16", 1], ["05-13", 0.62], ["06-02", 0]),
      mode("cold_summer_pier", 3.3, northCreel,
        ["06-05", 0], ["06-26", 0.63], ["07-16", 1], ["08-10", 0.60], ["08-30", 0]),
      mode("fall_pier", 8.1, [...northCreel, "CLM_OCTOBER_2026"],
        ["09-15", 0], ["10-08", 0.64], ["10-29", 1], ["11-16", 0.91], ["12-11", 0.57], ["01-11", 0])),
    target("ludington_mi", "brown_trout", "primary",
      mode("spring_pier", 7.6, northCreel,
        ["02-15", 0], ["03-18", 0.63], ["04-12", 1], ["05-07", 0.72], ["06-05", 0]),
      mode("fall_pier", 3.6, northCreel,
        ["09-15", 0], ["10-08", 0.64], ["10-29", 1], ["11-22", 0.62], ["12-21", 0.24], ["01-06", 0])),
    target("ludington_mi", "yellow_perch", "primary"),
    target("ludington_mi", "coho_salmon", "secondary",
      mode("spring_pier", 3.9, [...northCreel, "CLM_APRIL_2024"],
        ["03-06", 0], ["03-26", 0.57], ["04-16", 1], ["05-10", 0.60], ["05-29", 0]),
      mode("fall_pier", 5.4, northCreel,
        ["08-24", 0], ["09-16", 0.68], ["09-29", 1], ["10-19", 0.90], ["11-10", 0.50], ["11-29", 0])),
    target("ludington_mi", "smallmouth_bass", "secondary"),
    target("ludington_mi", "freshwater_drum", "secondary"),
    target("ludington_mi", "northern_pike", "secondary"),
    target("ludington_mi", "lake_trout", "secondary",
      mode("spring_coldwater_pier", 3.5, northCreel,
        ["03-01", 0], ["03-27", 0.60], ["04-17", 1], ["05-11", 0.55], ["05-30", 0]),
      mode("fall_coldwater_pier", 4.7, northCreel,
        ["09-20", 0], ["10-10", 0.62], ["10-27", 1], ["11-13", 0.84], ["11-30", 0.52], ["12-26", 0])),
    target("ludington_mi", "round_whitefish", "secondary",
      mode("fall_menominee", 4, [...northCreel, "CLM_ROUND_WHITEFISH_RESEARCH"],
        ["09-18", 0], ["10-07", 0.64], ["10-25", 1], ["11-17", 0.67], ["12-10", 0.24], ["12-26", 0])),
  ],
  manistee_mi: [
    target("manistee_mi", "chinook_salmon", "primary"),
    target("manistee_mi", "coho_salmon", "primary",
      mode("spring_pier", 3.8, [...northCreel, "CLM_MANISTEE_APRIL_2023"],
        ["03-03", 0], ["03-26", 0.54], ["04-19", 1], ["05-15", 0.78], ["06-06", 0]),
      mode("fall_pier", 8.2, [...northCreel, "CLM_SEPTEMBER_2026", "CLM_OCTOBER_2026"],
        ["08-22", 0], ["09-13", 0.65], ["09-29", 0.91], ["10-12", 1], ["11-07", 0.65], ["12-02", 0])),
    target("manistee_mi", "steelhead", "primary",
      mode("spring_pier", 6.8, [...northCreel, "CLM_MANISTEE_APRIL_2026"],
        ["02-16", 0], ["03-18", 0.61], ["04-17", 1], ["05-15", 0.76], ["06-06", 0]),
      mode("early_summer_coldwater_pier", 4.9, northCreel,
        ["05-30", 0], ["06-13", 0.65], ["06-27", 1], ["07-20", 0.65], ["08-18", 0]),
      mode("fall_pier", 8.9, [...northCreel, "CLM_OCTOBER_2026"],
        ["09-10", 0], ["10-05", 0.57], ["10-27", 1], ["11-14", 0.90], ["12-04", 0.59], ["01-07", 0])),
    target("manistee_mi", "brown_trout", "primary",
      mode("spring_pier", 8.2, [...northCreel, "CLM_MANISTEE_APRIL_2026", "CLM_MANISTEE_APRIL_2023"],
        ["02-09", 0], ["03-15", 0.57], ["04-17", 1], ["05-16", 0.93], ["06-12", 0.63], ["07-03", 0]),
      mode("fall_pier", 4.5, northCreel,
        ["09-07", 0], ["10-01", 0.54], ["10-25", 1], ["11-19", 0.71], ["12-14", 0.32], ["01-07", 0])),
    target("manistee_mi", "yellow_perch", "primary",
      mode("spring_pier_schooling", 7.2, [...northCreel, "CLM_MANISTEE_APRIL_2025", "CLM_MAY_2015"],
        ["03-20", 0], ["04-13", 0.67], ["05-07", 1], ["06-08", 0.76], ["07-10", 0.47], ["08-07", 0.24], ["09-06", 0])),
    target("manistee_mi", "walleye", "secondary",
      mode("spring_channel", 4.7, [...northCreel, "CLM_MANISTEE_APRIL_2024"],
        ["03-22", 0], ["04-09", 0.62], ["04-25", 1], ["05-20", 0.59], ["06-09", 0]),
      mode("summer_channel_low_light", 4.8, [...northCreel, "CLM_MANISTEE_AUGUST_2026"],
        ["06-12", 0], ["07-10", 0.59], ["08-04", 1], ["08-27", 0.63], ["09-22", 0])),
    target("manistee_mi", "smallmouth_bass", "secondary"),
    target("manistee_mi", "freshwater_drum", "secondary"),
    target("manistee_mi", "northern_pike", "secondary"),
    target("manistee_mi", "largemouth_bass", "secondary",
      mode("summer_harbor_cover", 4, [...northCreel, "CLM_MANISTEE_AUGUST_2026", "CLM_MANISTEE_JULY_2026"],
        ["06-10", 0], ["07-03", 0.62], ["07-31", 1], ["08-22", 0.75], ["09-18", 0.32], ["10-06", 0])),
    target("manistee_mi", "lake_trout", "primary",
      mode("spring_coldwater_pier", 5.5, [...northCreel, "CLM_MANISTEE_APRIL_2023"],
        ["03-02", 0], ["03-25", 0.62], ["04-14", 1], ["05-09", 0.62], ["05-28", 0]),
      mode("fall_winter_pier", 5.8, [...northCreel, "CLM_COLDWATER_PIER_LAKERS"],
        ["01-07", 0.48], ["02-06", 0.38], ["02-28", 0.31], ["03-20", 0], ["09-21", 0], ["10-09", 0.58],
        ["10-30", 1], ["11-16", 0.92], ["12-01", 0.62], ["12-21", 0.54])),
    target("manistee_mi", "lake_whitefish", "secondary",
      mode("spring_pier", 4, [...northCreel, "CLM_MANISTEE_APRIL_2025"],
        ["03-08", 0], ["04-01", 0.62], ["04-25", 1], ["05-15", 0.58], ["06-01", 0]),
      mode("fall_pier", 3.6, northCreel,
        ["09-24", 0], ["10-15", 0.62], ["10-31", 1], ["11-25", 0.65], ["12-17", 0])),
    target("manistee_mi", "round_whitefish", "secondary",
      mode("spring_menominee", 4, [...northCreel, "CLM_MANISTEE_APRIL_2023", "CLM_MANISTEE_APRIL_2025"],
        ["03-01", 0], ["03-27", 0.65], ["04-19", 1], ["05-10", 0.62], ["05-27", 0]),
      mode("fall_menominee", 4, [...northCreel, "CLM_ROUND_WHITEFISH_RESEARCH", "CLM_ARCHIVED_ROADMAP"],
        ["09-19", 0], ["10-11", 0.61], ["11-02", 1], ["11-25", 0.65], ["12-17", 0.24], ["12-31", 0])),
  ],
};

export function getCentralLakeMichiganPierTargets(cityId: string): readonly AuditedPierTarget[] | null {
  return Object.hasOwn(targetsByCity, cityId) ? targetsByCity[cityId as City] : null;
}

const hookRule = {
  evidenceId: "CLM_NOVEMBER_HOOK_RULE",
  authority: "Michigan Department of Natural Resources",
  title: "November channel hook regulations in Muskegon and White Lake",
  url: "https://www.michigan.gov/dnr/-/media/Project/Websites/dnr/Documents/LED/digests/2026-Michigan-Fishing-Regulations_web_accessible.pdf#page=32",
  reviewedAt: "2026-12-09",
};
const medberyPark = {
  evidenceId: "CLM_MEDBERY",
  authority: "City of Montague",
  title: "Medbery Park fishing access and hours",
  url: "https://cityofmontague.org/parks-amenities/medbery-park/",
  reviewedAt: "2026-12-09",
};
const southBreakwater: PierCastStructureRead = {
  structureId: "muskegon_outer_south_breakwater",
  displayName: "Outer South Breakwater",
  municipality: "Muskegon",
  disposition: "unresolved",
  accessStatus: "reported_closed",
  accessRoute: null,
  accessEvidence: [{
    evidenceId: "CLM_SEPTEMBER_2026",
    authority: "Michigan Department of Natural Resources",
    title: "September 30, 2026 weekly fishing report",
    url: "https://content.govdelivery.com/accounts/MIDNR/bulletins/42d38b0",
    reviewedAt: "2026-12-09",
  }],
  liveAccessStatus: "reported_closed",
  limitation: "The latest reviewed DNR access report lists the outer South Breakwater as closed. The south channel-side approach is a separate location. Check posted access.",
};

export function projectCentralLakeMichiganPierStructures(
  cityId: string,
  structures: PierCastStructureRead[],
): PierCastStructureRead[] {
  if (cityId !== "muskegon_mi" && cityId !== "whitehall_mi" && cityId !== "manistee_mi") return structures;
  const projected = structures.map((structure): PierCastStructureRead => {
    switch (structure.structureId) {
      case "muskegon_south_channel_pier":
        return {
          ...structure,
          limitation: "Only the public channel-side frontage is covered here. On the designated channel segment from November 1–30, use one single-pointed unweighted hook measuring ½ inch or less from point to shank. Check posted access.",
          accessEvidence: [...structure.accessEvidence.filter(({ evidenceId }) => evidenceId !== hookRule.evidenceId), hookRule],
        };
      case "muskegon_north_channel_platforms":
        return {
          ...structure,
          accessStatus: "route_unverified",
          accessRoute: null,
          limitation: "The state park lists the north-side fishing decks. Revetment work affected walkway access. Check the park or posted signs for current access. The November channel hook rule applies on the designated channel segment.",
          accessEvidence: [...structure.accessEvidence.filter(({ evidenceId }) => evidenceId !== hookRule.evidenceId), hookRule],
        };
      case "whitehall_medbery_park_channel_edge":
        return {
          ...structure,
          limitation: "Medbery Park hours are 6 a.m.–11 p.m. From November 1–30, use one single-pointed unweighted hook measuring ½ inch or less from point to shank in the White Lake channel.",
          accessEvidence: [
            ...structure.accessEvidence.filter(({ evidenceId }) =>
              evidenceId !== hookRule.evidenceId && evidenceId !== medberyPark.evidenceId
            ),
            medberyPark,
            hookRule,
          ],
        };
      case "manistee_stub_pier":
        return {
          ...structure,
          disposition: "candidate",
          accessStatus: "open_by_published_rules",
          accessRoute: {
            displayName: "Douglas Recreation Area / First Street Beach",
            streetAddress: "110 S. Lakeshore Drive, Manistee, MI 49660",
            latitude: 44.246457,
            longitude: -86.343570,
            coordinateSource: "Visit Manistee County First Street Beach / Douglas Park access coordinates",
          },
          limitation: "The short public fishing pier at First Street Beach has its own approach. Follow posted hours and access at the park.",
          accessEvidence: [{
            evidenceId: "CLM_MANISTEE_STUB_ACCESS",
            authority: "City of Manistee",
            title: "Douglas Recreation Area / First Street Beach",
            url: "https://www.manisteemi.gov/Facilities/Facility/Details/Douglas-Recreation-Area-First-Street-Bea-2",
            reviewedAt: "2026-12-09",
          }, {
            evidenceId: "CLM_MANISTEE_DIRECTIONS",
            authority: "Manistee County Visitors Bureau",
            title: "First Street Beach / Douglas Park access directions and coordinates",
            url: "https://s21124.pcdn.co/wp-content/uploads/2017/06/MCVB-CompleteTrailBinder-7-1-18.pdf#page=9",
            reviewedAt: "2026-12-09",
          }],
        };
      default:
        return structure;
    }
  });
  if (cityId === "muskegon_mi" && !projected.some(({ structureId }) => structureId === southBreakwater.structureId)) {
    projected.push(southBreakwater);
  }
  return projected;
}
