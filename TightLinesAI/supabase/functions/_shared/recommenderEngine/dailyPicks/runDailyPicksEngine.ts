import type { SharedConditionAnalysis } from "../../howFishingEngine/analyzeSharedConditions.ts";
import type { RecommenderRequest } from "../contracts/input.ts";
import type { SeasonalRowV4 } from "../v4/contracts.ts";
import type { DailyPickCandidatePool } from "./buildCandidatePool.ts";
import {
  buildDailyScenario,
  type DailyScenario,
} from "./buildDailyScenario.ts";
import { assertScenarioMatchesSeasonalRow } from "./assertScenarioMatchesSeasonalRow.ts";
import {
  dailyPoolWeather,
  drawDailySide,
  type SeasonAnchor,
} from "./drawDailyPicks.ts";
import type { CandidateScore } from "./scoreCandidate.ts";
import type {
  DailyPicksFamilyDiversityDiagnostics,
  DailyPicksFinalistPoolDiagnostics,
  DailyPicksSelection,
  DailyPicksVariant,
} from "./selectDailyPicks.ts";

export type DailyPicksEngineDiagnostics = {
  row_authored_lure_count: number;
  row_authored_fly_count: number;
  hard_gated_lure_candidate_count: number;
  hard_gated_fly_candidate_count: number;
  selected_lure_ids: readonly string[];
  selected_fly_ids: readonly string[];
  variant: DailyPicksVariant;
  avoid_lure_ids_applied: readonly string[];
  avoid_fly_ids_applied: readonly string[];
  scenario_tags: DailyScenario["scenario_tags"];
  surface_daily_gate: DailyScenario["surface_daily_gate"];
  missing_inputs: DailyScenario["missing_inputs"];
  confidence: DailyScenario["confidence"];
  family_diversity: DailyPicksFamilyDiversityDiagnostics;
  finalist_pools: DailyPicksFinalistPoolDiagnostics;
};

export type DailyPicksEngineResult = {
  row: SeasonalRowV4;
  scenario: DailyScenario;
  candidate_pool: DailyPickCandidatePool;
  lure_scores: CandidateScore[];
  fly_scores: CandidateScore[];
  selection: DailyPicksSelection;
  diagnostics: DailyPicksEngineDiagnostics;
};

export function runDailyPicksEngine(args: {
  req: RecommenderRequest;
  analysis: SharedConditionAnalysis;
  seasonalRow: SeasonalRowV4;
  seasonAnchors?: readonly SeasonAnchor[];
  seed: string;
  poolSeed?: string;
  variant: DailyPicksVariant;
  avoidLureIds?: readonly string[];
  avoidFlyIds?: readonly string[];
}): DailyPicksEngineResult {
  const scenario = buildDailyScenario({
    req: args.req,
    analysis: args.analysis,
    seasonalRow: args.seasonalRow,
  });
  const row = args.seasonalRow;
  assertScenarioMatchesSeasonalRow({ row, scenario });
  const anchors = args.seasonAnchors ?? [{ row, share: 1 }];
  const weather = dailyPoolWeather(args.req, scenario);
  const surfaceShare = anchors.reduce(
    (total, anchor) =>
      total + (anchor.row.surface_seasonally_possible ? anchor.share : 0),
    0,
  );
  const surfaceSupport = Math.min(surfaceShare, weather.surface);
  const surfaceLeadSupport = surfaceShare * weather.surfaceLead;
  if (surfaceSupport > 0) scenario.surface_windows = weather.surfaceWindows;
  scenario.surface_daily_gate = surfaceSupport <= 0
    ? "closed"
    : surfaceLeadSupport >= 0.55
    ? "open"
    : "caution";
  scenario.surface_daily_reason_codes = [
    surfaceShare === 0 ? "seasonal_surface_closed" : "seasonal_surface_blend",
    surfaceSupport === 0
      ? "weather_or_season_surface_closed"
      : surfaceLeadSupport > 0
      ? "weather_window_surface_fit"
      : "surface_backup_only",
  ];
  scenario.scenario_tags = scenario.scenario_tags.filter((tag) =>
    tag !== "calm_surface" && tag !== "low_light_surface" &&
    tag !== "wind_reaction"
  );
  if (surfaceSupport > 0 && weather.wind != null && weather.wind < 8) {
    scenario.scenario_tags.push("calm_surface");
  }
  if (surfaceSupport > 0 && scenario.light_mode === "low_light") {
    scenario.scenario_tags.push("low_light_surface");
  }
  if (weather.windSearch >= 0.40) scenario.scenario_tags.push("wind_reaction");
  const draw = {
    row,
    anchors,
    scenario,
    weather,
    seed: args.seed,
    poolSeed: args.poolSeed ?? args.seed,
    variant: args.variant,
  };
  const lures = drawDailySide({
    ...draw,
    side: "lure",
    avoidIds: args.avoidLureIds,
  });
  const flies = drawDailySide({
    ...draw,
    side: "fly",
    avoidIds: args.avoidFlyIds,
  });
  const candidatePool = { lures: lures.candidates, flies: flies.candidates };
  const selection = {
    lure_of_the_day: lures.top,
    honorable_lure: lures.backup,
    fly_of_the_day: flies.top,
    honorable_fly: flies.backup,
  };

  return {
    row: args.seasonalRow,
    scenario,
    candidate_pool: candidatePool,
    lure_scores: lures.wireCandidates,
    fly_scores: flies.wireCandidates,
    selection,
    diagnostics: {
      row_authored_lure_count: args.seasonalRow.primary_lure_ids.length,
      row_authored_fly_count: args.seasonalRow.primary_fly_ids.length,
      hard_gated_lure_candidate_count: candidatePool.lures.length,
      hard_gated_fly_candidate_count: candidatePool.flies.length,
      selected_lure_ids: [
        selection.lure_of_the_day.profile.id,
        selection.honorable_lure.profile.id,
      ],
      selected_fly_ids: [
        selection.fly_of_the_day.profile.id,
        selection.honorable_fly.profile.id,
      ],
      variant: args.variant,
      avoid_lure_ids_applied: args.avoidLureIds ?? [],
      avoid_fly_ids_applied: args.avoidFlyIds ?? [],
      scenario_tags: scenario.scenario_tags,
      surface_daily_gate: scenario.surface_daily_gate,
      missing_inputs: scenario.missing_inputs,
      confidence: scenario.confidence,
      family_diversity: { lures: lures.family, flies: flies.family },
      finalist_pools: [...lures.diagnostics, ...flies.diagnostics],
    },
  };
}
