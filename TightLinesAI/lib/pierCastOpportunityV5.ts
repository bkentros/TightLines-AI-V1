import type {
  PierCastCityReportReadV4,
  PierCastConditionsMapResponseV4,
  PierCastLeaderboardResponseV4,
  PierCastSeasonalBandV4,
  PierCastSpeciesConditionsReadV4,
} from "./pierCastConditionsV4.ts";
import type { PierCastSpeciesId } from "./pierCastContracts.ts";
import {
  PIER_CAST_V3_PAIR_CALIBRATIONS,
  type PierCastV3ModePotential,
  type PierCastV3PairCalibration,
} from "../supabase/functions/_shared/pierCastEngine/config/v3Calibration.ts";
import {
  getAuditedPierPair,
  getAuditedPierTarget,
  getAuditedPierTargets,
  PIER_CAST_TARGET_AUDIT,
} from "../supabase/functions/_shared/pierCastEngine/config/pierTargetAudit.ts";
import {
  evaluatePierCastV3ModePotentials,
  pierCastV3RegulationClosureApplies,
} from "../supabase/functions/_shared/pierCastEngine/scoring/modesV3.ts";
import { calculatePierCastV3Opportunity } from "../supabase/functions/_shared/pierCastEngine/scoring/opportunityV3.ts";
import { getPierCastLakeTroutV5Candidate } from "../supabase/functions/_shared/pierCastEngine/config/lakeTroutV5.candidate.ts";
import { evaluatePierCastLakeTroutOpportunityV5 } from "./pierCastLakeTroutV5.ts";
import {
  PIER_CAST_LIMITED_MAX_SCORE,
  PIER_CAST_MAIN_WINDOW_MIN_AVAILABILITY,
  pierCastLegacyTimingCodeV5,
} from "./pierCastOpportunityPresentationV5.ts";
import { applyPierCastSalmonidBatch1V5 } from "./pierCastSalmonidBatch1V5.ts";
import { applyPierCastSalmonidBatch2V5 } from "./pierCastSalmonidBatch2V5.ts";
import { applyPierCastSalmonidSeasonalityV18 } from "./pierCastSalmonidSeasonalityV18.ts";
import {
  addPierCastChinookJulyOpportunity,
  limitPierCastChinookMode,
} from "./pierCastChinookSummer.ts";
import {
  pierCastTemperatureSuitabilityV18,
  projectPierCastThermalMatchV18,
} from "./pierCastTemperatureFitV18.ts";

export const PIER_CAST_OPPORTUNITY_V5_CANDIDATE_VERSION =
  "piercast-opportunity-v5-1.18-salmonid-seasonality-v2" as const;

export type PierCastOpportunityTimingV5 =
  | "off"
  | "approaching"
  | "peak"
  | "past"
  | "in_season";

export type PierCastOpportunityEvaluationV5 = {
  score: number | null;
  /** Active mode curve value retained for the frozen response projection. */
  availability: number;
  /** Availability used to label the season phase. */
  phaseAvailability: number;
  trend: "building" | "steady" | "fading";
  band: PierCastSeasonalBandV4 | null;
  timing: PierCastOpportunityTimingV5;
  closed: boolean;
  evidenceGrade: "A" | "B" | "C";
  evidenceIds: readonly string[];
  modeId: string;
};

export type PierCastOpportunityRankingCandidateV5 = {
  ranked: boolean;
  score: number | null;
  thermalValue: number | null;
  stableId: string;
};

/**
 * One ranking rule for every 1.18 city surface. Public labels are intentionally
 * broad, so two Fair species are ordered by their hidden unrounded opportunity
 * score, then water fit, then a stable ID. Scores remain internal.
 */
export function comparePierCastOpportunityCandidatesV5(
  left: PierCastOpportunityRankingCandidateV5,
  right: PierCastOpportunityRankingCandidateV5,
): number {
  const leftRated = left.ranked && left.score !== null &&
    Number.isFinite(left.score);
  const rightRated = right.ranked && right.score !== null &&
    Number.isFinite(right.score);
  if (leftRated !== rightRated) return rightRated ? 1 : -1;
  if (leftRated && rightRated) {
    const scoreDifference = right.score! - left.score!;
    if (Math.abs(scoreDifference) > 0.0001) return scoreDifference;
    const leftThermal = left.thermalValue !== null &&
        Number.isFinite(left.thermalValue)
      ? left.thermalValue
      : -1;
    const rightThermal = right.thermalValue !== null &&
        Number.isFinite(right.thermalValue)
      ? right.thermalValue
      : -1;
    if (rightThermal !== leftThermal) return rightThermal - leftThermal;
  }
  return left.stableId.localeCompare(right.stableId);
}

function opportunityBand(score: number): PierCastSeasonalBandV4 {
  if (score > 8) return "excellent";
  if (score > 6) return "good";
  if (score > PIER_CAST_LIMITED_MAX_SCORE) return "fair";
  return "poor";
}

function shiftedLocalDate(localDate: string, days: number): string {
  const instant = new Date(`${localDate}T12:00:00.000Z`);
  instant.setUTCDate(instant.getUTCDate() + days);
  return instant.toISOString().slice(0, 10);
}

function validLocalDate(localDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) return false;
  const instant = new Date(`${localDate}T12:00:00.000Z`);
  return Number.isFinite(instant.getTime()) &&
    instant.toISOString().slice(0, 10) === localDate;
}

function evaluateOpportunityModes(pair: PierCastV3PairCalibration, localDate: string, audited: boolean) {
  const modes = evaluatePierCastV3ModePotentials({ localDate, modes: pair.modes });
  return pair.speciesId === "chinook_salmon"
    ? modes.map((mode) => limitPierCastChinookMode(pair.cityId, localDate, mode, audited))
    : modes;
}

function pairSeasonalAvailability(
  pair: PierCastV3PairCalibration,
  modes: readonly PierCastV3ModePotential[],
  audited: boolean,
): number | null {
  if (modes.length !== pair.modes.length || modes.length === 0) return null;
  if (audited) {
    return Math.max(...modes.map((mode) => mode.seasonalAvailability));
  }
  const annualCeiling = Math.max(
    ...pair.modes.map((mode) => mode.fisheryStrength),
  );
  const activePotential = Math.max(
    ...modes.map((mode) => mode.seasonalPotential),
  );
  if (annualCeiling <= 1) return null;
  return Math.min(
    1,
    Math.max(0, (activePotential - 1) / (annualCeiling - 1)),
  );
}

function pairTrend(input: {
  localDate: string;
  pair: PierCastV3PairCalibration;
  audited: boolean;
}): "building" | "steady" | "fading" {
  const { pair, audited, localDate } = input;
  const before = pairSeasonalAvailability(
    pair,
    evaluateOpportunityModes(pair, shiftedLocalDate(localDate, -7), audited),
    audited,
  );
  const after = pairSeasonalAvailability(
    pair,
    evaluateOpportunityModes(pair, shiftedLocalDate(localDate, 7), audited),
    audited,
  );
  if (before === null || after === null) return "steady";
  const delta = after - before;
  return delta > 0.025 ? "building" : delta < -0.025 ? "fading" : "steady";
}

function timingFor(input: {
  availability: number;
  trend: "building" | "steady" | "fading";
  closed: boolean;
}): PierCastOpportunityTimingV5 {
  return pierCastLegacyTimingCodeV5({
    availability: input.availability,
    trend: input.trend,
    regulationOpen: !input.closed,
    accessOpen: true,
  }) ?? "off";
}

/** Temperature suitability on the species' evidence-reviewed 1.18 curve. */
export function pierCastTemperatureSuitabilityV5(
  speciesId: PierCastSpeciesId,
  temperatureC: number | null,
): number | null {
  return pierCastTemperatureSuitabilityV18(speciesId, temperatureC);
}

/**
 * Returns the effective app-local calibration after both reviewed salmonid
 * batches have been applied. The evaluator also applies daily Chinook limits
 * before choosing an active mode and computing the season phase.
 */
export function getPierCastOpportunityPairV5(input: {
  cityId: string;
  speciesId: PierCastSpeciesId;
  auditedTargets?: boolean;
}): PierCastV3PairCalibration | null {
  if (input.auditedTargets && getAuditedPierTargets(input.cityId)) {
    if (!getAuditedPierTarget(input.cityId, input.speciesId)) return null;
    const localPair = getAuditedPierPair(input.cityId, input.speciesId);
    if (localPair) return addPierCastChinookJulyOpportunity(localPair);
  }
  if (input.speciesId === "lake_trout") return null;
  const basePair = PIER_CAST_V3_PAIR_CALIBRATIONS.find((candidate) =>
    candidate.cityId === input.cityId &&
    candidate.speciesId === input.speciesId
  );
  return basePair
    ? addPierCastChinookJulyOpportunity(applyPierCastSalmonidSeasonalityV18(
      applyPierCastSalmonidBatch2V5(applyPierCastSalmonidBatch1V5(basePair)),
    ))
    : null;
}

/**
 * Canonical 1.18 candidate calculation for a city/species/local-date tuple.
 * The number never enters the UI; it only supplies ordering and word labels.
 */
export function evaluatePierCastOpportunityV5(input: {
  cityId: string;
  speciesId: PierCastSpeciesId;
  localDate: string;
  thermalValue: number | null;
  auditedTargets?: boolean;
}): PierCastOpportunityEvaluationV5 | null {
  if (!validLocalDate(input.localDate)) return null;
  const audited = !!input.auditedTargets && !!getAuditedPierTargets(input.cityId);
  const auditedTarget = audited ? getAuditedPierTarget(input.cityId, input.speciesId) : undefined;
  if (audited && !auditedTarget) return null;
  const thermalValue = !auditedTarget?.riverName && input.thermalValue !== null &&
      Number.isFinite(input.thermalValue) && input.thermalValue >= 0 &&
      input.thermalValue <= 1
    ? input.thermalValue
    : null;
  if (input.speciesId === "lake_trout" && !audited) {
    const lakeTrout = evaluatePierCastLakeTroutOpportunityV5({
      cityId: input.cityId,
      localDate: input.localDate,
      thermalValue,
    });
    return lakeTrout
      ? {
        score: lakeTrout.score,
        availability: lakeTrout.availability,
        phaseAvailability: lakeTrout.availability,
        trend: lakeTrout.trend,
        band: lakeTrout.band,
        timing: lakeTrout.timing,
        closed: lakeTrout.closed,
        evidenceGrade: lakeTrout.evidenceGrade,
        evidenceIds: lakeTrout.sourceIds,
        modeId: "lake_trout_all_city_v5",
      }
      : null;
  }
  const pair = getPierCastOpportunityPairV5(input);
  if (!pair) return null;
  const modes = evaluateOpportunityModes(pair, input.localDate, audited);
  if (modes.length !== pair.modes.length) return null;
  const closed = pierCastV3RegulationClosureApplies({
    localDate: input.localDate,
    pair,
  });
  const opportunity = thermalValue === null
    ? null
    : calculatePierCastV3Opportunity({
      modes,
      temperatureSuitability: thermalValue,
      allowDisabledConfiguration: true,
    });
  const active = opportunity?.status === "available"
    ? opportunity.activeMode
    : [...modes].sort((left, right) =>
      right.seasonalPotential - left.seasonalPotential ||
      left.modeCalibrationId.localeCompare(right.modeCalibrationId)
    )[0] ?? null;
  if (!active) return null;
  const configuredMode = pair.modes.find((mode) =>
    mode.modeCalibrationId === active.modeCalibrationId
  );
  if (!configuredMode) return null;
  const phaseAvailability = pairSeasonalAvailability(pair, modes, audited);
  if (phaseAvailability === null) return null;
  const trend = pairTrend({ localDate: input.localDate, pair, audited });
  const score = opportunity?.status === "available" && !closed
    ? opportunity.score
    : null;
  const availability = active.seasonalAvailability;
  return {
    score,
    availability,
    phaseAvailability,
    trend,
    band: closed ||
        phaseAvailability < PIER_CAST_MAIN_WINDOW_MIN_AVAILABILITY
      ? "usually_off"
      : score === null
      ? null
      : opportunityBand(score),
    timing: timingFor({ availability: phaseAvailability, trend, closed }),
    closed,
    evidenceGrade: configuredMode.evidenceGrade,
    evidenceIds: configuredMode.fisheryEvidenceIds,
    modeId: configuredMode.modeId,
  };
}

export function projectPierCastSpeciesConditionsV5(input: {
  cityId: string;
  species: PierCastSpeciesConditionsReadV4;
  auditedTargets?: boolean;
}): {
  species: PierCastSpeciesConditionsReadV4;
  evaluation: PierCastOpportunityEvaluationV5 | null;
} {
  const riverName = input.auditedTargets
    ? getAuditedPierTarget(input.cityId, input.species.speciesId)?.riverName
    : undefined;
  // The scoped river fishery has season evidence, while this feed only models the lake.
  const thermalMatch: PierCastSpeciesConditionsReadV4["thermalMatch"] = riverName
    ? {
      status: "unavailable",
      value: null,
      band: null,
      temperatureC: null,
      optimumRangeC: null,
      distanceFromOptimumC: null,
      curveId: null,
      validAt: null,
      sourceKind: "model",
      reasonCodes: ["source_unavailable"],
    }
    : projectPierCastThermalMatchV18(input.species.speciesId, input.species.thermalMatch);
  const species = { ...input.species, thermalMatch };
  const localDate = species.seasonalOutlook.localDate;
  const thermalValue = thermalMatch.status === "available"
    ? thermalMatch.value
    : null;
  const evaluation = evaluatePierCastOpportunityV5({
    cityId: input.cityId,
    speciesId: species.speciesId,
    localDate,
    thermalValue,
    auditedTargets: input.auditedTargets,
  });
  if (!evaluation) {
    const lakeTroutCandidate = species.speciesId === "lake_trout"
      ? getPierCastLakeTroutV5Candidate(input.cityId)
      : null;
    if (lakeTroutCandidate?.decision !== "research_hold") {
      return { species, evaluation: null };
    }
    // A research hold is an affirmative 1.18 product decision, not permission
    // to inherit a stale rating from the frozen server response. Fail closed
    // even if an older or inconsistent payload marks the row as ranked.
    const reasonCodes = [
      ...species.reasonCodes.filter((code) =>
        code !== "targeting_restricted" && code !== "targeting_unknown"
      ),
      "lake_trout_research_hold",
      "targeting_unknown",
    ];
    return {
      evaluation: null,
      species: {
        ...species,
        targetingEligibility: "unknown",
        rankingDisposition: "unranked",
        reasonCodes: [...new Set(reasonCodes)],
      },
    };
  }
  // The owner-approved v5 lake-trout calibration owns lake-trout legal gates
  // (its closedMonths follow the 2026 Michigan management units). The frozen
  // v4 server data still carries a stale Oct-Dec closure for Oscoda (MH-3 is
  // open all year), so the server flag must not override v5 for lake trout.
  const v5OwnsGates = species.speciesId === "lake_trout";
  const restricted = evaluation.closed ||
    (!v5OwnsGates && species.targetingEligibility === "restricted");
  const unknown = !v5OwnsGates && species.targetingEligibility === "unknown";
  const ranked = !restricted && !unknown && evaluation.score !== null;
  const fallbackBand = species.speciesId !== "chinook_salmon" &&
      species.seasonalOutlook.status === "available"
    ? species.seasonalOutlook.band
    : "poor";
  return {
    evaluation,
    species: {
      ...species,
      thermalMatch,
      seasonalOutlook: {
        status: "available",
        value: Math.round(evaluation.availability * 10_000) / 10_000,
        band: evaluation.band ?? fallbackBand,
        stage: evaluation.timing === "off"
          ? "off"
          : evaluation.timing === "approaching"
          ? "building"
          : evaluation.timing === "past"
          ? "fading"
          : "active",
        trend: evaluation.trend,
        profileId: PIER_CAST_OPPORTUNITY_V5_CANDIDATE_VERSION,
        basis: "regional_with_local_context",
        localDate,
        reasonCodes: [
          `pier_cast_v5_timing:${evaluation.timing}`,
          `pier_cast_v5_mode:${evaluation.modeId}`,
        ],
      },
      targetingEligibility: evaluation.closed
        ? "restricted"
        : v5OwnsGates
        ? "eligible"
        : species.targetingEligibility,
      rankingDisposition: ranked
        ? "ranked"
        : restricted
        ? "blocked"
        : "unranked",
      localFisheryContext: {
        status: "available",
        label: evaluation.evidenceGrade === "A" ? "established" : "documented",
        evidenceIds: [...evaluation.evidenceIds],
        ...(riverName ? { riverName } : {}),
        affectsRanking: false,
      },
      reasonCodes: (() => {
        const base = v5OwnsGates
          ? species.reasonCodes.filter((code) =>
            code !== "targeting_restricted" && code !== "targeting_unknown" &&
            code !== "lake_trout_research_hold"
          )
          : species.reasonCodes;
        return evaluation.closed && !base.includes("targeting_restricted")
          ? [...base, "targeting_restricted"]
          : base;
      })(),
    },
  };
}

/** Projects and orders one city's species by the shared opportunity score. */
export function rankPierCastSpeciesConditionsV5<
  T extends PierCastSpeciesConditionsReadV4,
>(input: {
  cityId: string;
  species: readonly T[];
  auditedTargets?: boolean;
}) {
  return input.species.map((source) => {
    const projected = projectPierCastSpeciesConditionsV5({
      cityId: input.cityId,
      species: source,
      auditedTargets: input.auditedTargets,
    });
    return {
      row: { ...source, ...projected.species } as T,
      ranking: {
        ranked: projected.species.rankingDisposition === "ranked",
        score: projected.evaluation?.score ?? null,
        thermalValue: projected.species.thermalMatch.status === "available"
          ? projected.species.thermalMatch.value
          : null,
        stableId: projected.species.speciesId,
      },
    };
  }).sort((left, right) =>
    comparePierCastOpportunityCandidatesV5(left.ranking, right.ranking)
  );
}

/** Selects one city's best species with the exact shared 1.18 ranking rule. */
export function selectPierCastTopSpeciesConditionsV5<
  T extends PierCastSpeciesConditionsReadV4,
>(input: {
  cityId: string;
  species: readonly T[];
  auditedTargets?: boolean;
  inWindowOnly?: boolean;
}): T | null {
  const candidates = rankPierCastSpeciesConditionsV5(input);
  const leader = candidates.find(({ row }) =>
    !input.inWindowOnly || (row.seasonalOutlook.status === "available" &&
      row.seasonalOutlook.band !== "usually_off")
  );
  return leader?.ranking.ranked && leader.ranking.score !== null &&
      Number.isFinite(leader.ranking.score)
    ? leader.row
    : null;
}

/** Applies the common hidden score to the species leaderboard. */
export function projectPierCastLeaderboardV5(
  leaderboard: PierCastLeaderboardResponseV4,
  auditedTargets = false,
): PierCastLeaderboardResponseV4 {
  const speciesId = leaderboard.selectedSpeciesId;
  if (!speciesId || (speciesId === "lake_trout" && !auditedTargets)) return leaderboard;
  const evaluated = leaderboard.cities.filter((row) =>
    !auditedTargets || !getAuditedPierTargets(row.cityId) ||
    !!getAuditedPierTarget(row.cityId, speciesId)
  ).map((row) => {
    const projected = projectPierCastSpeciesConditionsV5({
      cityId: row.cityId,
      species: row,
      auditedTargets,
    });
    return {
      row: { ...row, ...projected.species, rank: null },
      score: projected.evaluation?.score ?? null,
    };
  });
  evaluated.sort((left, right) =>
    comparePierCastOpportunityCandidatesV5(
      {
        ranked: left.row.rankingDisposition === "ranked",
        score: left.score,
        thermalValue: left.row.thermalMatch.status === "available"
          ? left.row.thermalMatch.value
          : null,
        stableId: `${left.row.displayName}:${left.row.cityId}`,
      },
      {
        ranked: right.row.rankingDisposition === "ranked",
        score: right.score,
        thermalValue: right.row.thermalMatch.status === "available"
          ? right.row.thermalMatch.value
          : null,
        stableId: `${right.row.displayName}:${right.row.cityId}`,
      },
    )
  );
  let rank = 0;
  const cities = evaluated.map(({ row }) => ({
    ...row,
    rank: row.rankingDisposition === "ranked" ? ++rank : null,
  }));
  const bestSeasonalBand =
    cities.find((row) => row.rankingDisposition === "ranked")?.seasonalOutlook
      .band ?? null;
  return {
    ...leaderboard,
    targetSpecies: leaderboard.targetSpecies.map((option) =>
      option.speciesId === speciesId
        ? {
          ...option,
          bestSeasonalBand,
          availableCityCount: rank,
        }
        : option
    ),
    cities,
  };
}

function mapLocalDate(instant: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

function mapTemperatureAt(
  city: PierCastConditionsMapResponseV4["cities"][number],
  generatedAt: string,
): number | null {
  const target = Date.parse(generatedAt);
  if (!Number.isFinite(target)) return null;
  const point = city.temperatureTimeline.reduce<
    (typeof city.temperatureTimeline)[number] | null
  >((nearest, candidate) => {
    if (!Number.isFinite(candidate.temperatureC)) return nearest;
    if (!nearest) return candidate;
    return Math.abs(Date.parse(candidate.validAt) - target) <
        Math.abs(Date.parse(nearest.validAt) - target)
      ? candidate
      : nearest;
  }, null);
  return point?.temperatureC ?? null;
}

/**
 * Replaces every target picker's legacy relative-season summary with the
 * absolute v5 result. One all-city temperature map supplies every species, so
 * selecting a tab never changes its `Best` label merely by loading that board.
 */
export function projectPierCastTargetSpeciesSummariesV5(input: {
  leaderboard: PierCastLeaderboardResponseV4;
  map: PierCastConditionsMapResponseV4;
  auditedTargets?: boolean;
}): PierCastLeaderboardResponseV4 {
  const { leaderboard, map } = input;
  const selectedSpeciesId = leaderboard.selectedSpeciesId;
  return {
    ...leaderboard,
    targetSpecies: leaderboard.targetSpecies.map((option) => {
      // The fully projected selected board remains authoritative for its exact
      // eligibility gates and count.
      if (option.speciesId === selectedSpeciesId) return option;
      const evaluated = map.cities.flatMap((city) => {
        const temperatureC = mapTemperatureAt(city, leaderboard.generatedAt);
        const thermalValue = pierCastTemperatureSuitabilityV5(
          option.speciesId,
          temperatureC,
        );
        const localDate = mapLocalDate(leaderboard.generatedAt, city.timezone);
        const opportunity = evaluatePierCastOpportunityV5({
          cityId: city.cityId,
          speciesId: option.speciesId,
          localDate,
          thermalValue,
          auditedTargets: input.auditedTargets,
        });
        return opportunity && opportunity.score !== null && !opportunity.closed
          ? [{
            cityId: city.cityId,
            score: opportunity.score,
            band: opportunity.band,
            thermalValue: thermalValue ?? 0,
          }]
          : [];
      }).sort((left, right) =>
        right.score - left.score ||
        right.thermalValue - left.thermalValue ||
        left.cityId.localeCompare(right.cityId)
      );
      return {
        ...option,
        bestSeasonalBand: evaluated[0]?.band ?? null,
        availableCityCount: evaluated.length,
      };
    }),
  };
}

/** Never present an unselected v4 seasonal phase as a v5 `Best today` label. */
export function clearUnverifiedPierCastTargetSummariesV5(
  leaderboard: PierCastLeaderboardResponseV4,
): PierCastLeaderboardResponseV4 {
  return {
    ...leaderboard,
    targetSpecies: leaderboard.targetSpecies.map((option) =>
      option.speciesId === leaderboard.selectedSpeciesId
        ? option
        : { ...option, bestSeasonalBand: null }
    ),
  };
}

/**
 * Projects every city-report label locally and removes old standings. This is
 * safe even when the selected leaderboard cannot be fetched, so a saved or
 * degraded report never exposes the v4 relative-season band as Today's label.
 */
export function projectPierCastCityReportLabelsV5(
  report: PierCastCityReportReadV4,
  auditedTargets = false,
): PierCastCityReportReadV4 {
  const audited = auditedTargets && !!getAuditedPierTargets(report.cityId);
  const supported = report.species.filter((species) =>
    !audited || !!getAuditedPierTarget(report.cityId, species.speciesId)
  );
  const species = rankPierCastSpeciesConditionsV5({
    cityId: report.cityId,
    species: supported,
    auditedTargets,
  }).map(({ row }) => row);
  const selectedSpeciesId = species.some((row) => row.speciesId === report.selectedSpeciesId)
    ? report.selectedSpeciesId
    : species[0]?.speciesId ?? report.selectedSpeciesId;
  return {
    ...report,
    ...(audited ? { targetAuditVersion: PIER_CAST_TARGET_AUDIT } : {}),
    selectedSpeciesId,
    species,
    speciesStandings: [],
  };
}
