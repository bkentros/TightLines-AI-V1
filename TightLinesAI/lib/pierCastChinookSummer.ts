import type {
  PierCastV3ModePotential,
  PierCastV3PairCalibration,
} from "../supabase/functions/_shared/pierCastEngine/config/v3Calibration.ts";
import { PIER_CAST_LIMITED_MAX_SCORE } from "./pierCastOpportunityPresentationV5.ts";

const TRANSIENT_MAX_AVAILABILITY = 0.7;

// Michigan Pier/Dock creel positives and exact-pier reports support these
// June windows. The Wisconsin DNR's shore fishery guidance supports retaining
// the low June lead-in already configured at Wisconsin ports.
const JUNE_MICHIGAN_PORTS = new Set<PierCastV3PairCalibration["cityId"]>([
  "charlevoix_mi",
  "ludington_mi",
  "manistee_mi",
]);

const JULY_CREEL_STRENGTH: Readonly<Partial<Record<PierCastV3PairCalibration["cityId"], number>>> = {
  holland_mi: 3.2,
  muskegon_mi: 3.6,
  pentwater_mi: 3.2,
  south_haven_mi: 3.6,
  whitehall_mi: 3.9,
};

/** Fill mid-July gaps where local Pier/Dock catches are documented. */
export function addPierCastChinookJulyOpportunity(
  pair: PierCastV3PairCalibration,
): PierCastV3PairCalibration {
  if (pair.speciesId !== "chinook_salmon") return pair;
  const fisheryStrength = JULY_CREEL_STRENGTH[pair.cityId];
  if (!fisheryStrength) return pair;
  return {
    ...pair,
    modes: [...pair.modes, {
      modeCalibrationId: `${pair.cityId}__chinook_salmon__summer_creel__2026_12`,
      modeId: "summer_creel",
      modeName: "Occasional summer pier access",
      evidenceGrade: "B",
      fisheryStrength,
      availabilityKnots: [
        { monthDay: "06-30", availability: 0 },
        { monthDay: "07-07", availability: 0.55 },
        { monthDay: "07-15", availability: 1 },
        { monthDay: "07-31", availability: 0.8 },
        { monthDay: "08-15", availability: 0.45 },
        { monthDay: "08-30", availability: 0 },
      ],
      thermalCurveId: pair.modes[0]!.thermalCurveId,
      fisheryEvidenceIds: ["MI_CREEL_DASHBOARD"],
      limitations: [
        "Creel estimates cover the port's Pier/Dock fishery and resolve months, not individual structures or dates.",
        "The summer curve represents intermittent access and is capped at Limited.",
      ],
      promotionEligible: false,
    }],
  };
}

/** Shore access from transient cold water and the fall run carry distinct ceilings. */
export function limitPierCastChinookMode(
  cityId: PierCastV3PairCalibration["cityId"],
  localDate: string,
  mode: PierCastV3ModePotential,
  auditedTargets = false,
): PierCastV3ModePotential {
  const monthDay = localDate.slice(5);
  const day = Number(monthDay.slice(3));
  const isStaging = mode.modeId.startsWith("fall_");
  const isSummer = mode.modeId.startsWith("summer_");
  const hasJuneEvidence = cityId.endsWith("_wi") || JUNE_MICHIGAN_PORTS.has(cityId) ||
    (auditedTargets && cityId === "frankfort_elberta_mi");
  const limitedAvailability = Math.min(
    TRANSIENT_MAX_AVAILABILITY,
    (PIER_CAST_LIMITED_MAX_SCORE - 1) / (mode.fisheryStrength - 1),
  );
  let availability = mode.seasonalAvailability;
  let potentialCeiling = mode.fisheryStrength;

  if (isStaging && monthDay >= "06-01" && monthDay < "08-27") {
    // Local fall curves control the actual onset. Their early lead-in stays
    // Limited until late August, when the ceiling is restored over one week.
    const stagingProgress = monthDay < "08-20" ? 0 : (day - 20) / 7;
    const stagingCeiling = limitedAvailability + (1 - limitedAvailability) * stagingProgress;
    availability = Math.min(availability, stagingCeiling);
    if (stagingProgress === 0) potentialCeiling = PIER_CAST_LIMITED_MAX_SCORE;
  } else if (isStaging) {
    return mode;
  } else if (monthDay.startsWith("06-")) {
    availability = hasJuneEvidence ? availability * limitedAvailability : 0;
    potentialCeiling = PIER_CAST_LIMITED_MAX_SCORE;
  } else if (isSummer) {
    // Keep the transient mode Limited even where its tail overlaps staging.
    const julyLeadIn = !hasJuneEvidence && monthDay >= "07-01" && monthDay < "07-07"
      ? day / 7
      : 1;
    availability *= limitedAvailability * julyLeadIn;
    potentialCeiling = PIER_CAST_LIMITED_MAX_SCORE;
  } else if (monthDay >= "05-25" && monthDay <= "05-31") {
    // Carry the spring window smoothly into its more conservative June limit.
    const juneFactor = hasJuneEvidence ? limitedAvailability : 0;
    availability *= 1 - (1 - juneFactor) * (day - 24) / 8;
  } else if (monthDay >= "07-01" && monthDay < "08-27") {
    // Any remaining spring-mode tail is also an intermittent opportunity.
    availability *= limitedAvailability;
    potentialCeiling = PIER_CAST_LIMITED_MAX_SCORE;
  }

  const potential = Math.min(potentialCeiling, 1 + (mode.fisheryStrength - 1) * availability);
  if (availability === mode.seasonalAvailability && potential === mode.seasonalPotential) return mode;
  return {
    ...mode,
    seasonalAvailability: availability,
    seasonalPotential: potential,
  };
}
