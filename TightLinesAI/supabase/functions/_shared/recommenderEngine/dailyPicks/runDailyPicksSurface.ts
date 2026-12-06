import { seasonalBracket } from "../../howFishingEngine/config/seasonalInterpolation.ts";
import { smoothWeatherTransition } from "../../howFishingEngine/score/engineScoreMath.ts";
import type { SharedConditionAnalysis } from "../../howFishingEngine/analyzeSharedConditions.ts";
import type { RecommenderRequest } from "../contracts/input.ts";
import { analyzeRecommenderConditions } from "../sharedAnalysis.ts";
import { resolveDailyPicksSeasonalRow } from "./resolveDailyPicksSeasonalRow.ts";
import { runDailyPicksEngine } from "./runDailyPicksEngine.ts";
import {
  type DailyPicksFutureResponse,
  shapeDailyPicksResponse,
} from "./shapeDailyPicksResponse.ts";
import type { DailyPicksVariant } from "./selectDailyPicks.ts";

export function runDailyPicksSurface(
  req: RecommenderRequest,
  options: {
    seed: string;
    poolSeed?: string;
    variant: DailyPicksVariant;
    avoidLureIds?: readonly string[];
    avoidFlyIds?: readonly string[];
    analysis?: SharedConditionAnalysis;
  },
): DailyPicksFutureResponse {
  const analysis = options.analysis ?? analyzeRecommenderConditions(req);
  const seasonalRow = resolveDailyPicksSeasonalRow({
    species: req.species,
    region_key: req.location.region_key,
    month: req.location.month,
    water_type: req.context,
  });
  const bracket = seasonalBracket(req.location.local_date);
  const nextShare = smoothWeatherTransition(0, 1, bracket.fraction);
  const seasonAnchors = [bracket.from, bracket.to].map((month, index) => ({
    row: month === seasonalRow.month
      ? seasonalRow
      : resolveDailyPicksSeasonalRow({
        species: req.species,
        region_key: req.location.region_key,
        month,
        water_type: req.context,
      }),
    share: index === 0 ? 1 - nextShare : nextShare,
  }));
  const result = runDailyPicksEngine({
    req,
    analysis,
    seasonalRow,
    seasonAnchors,
    seed: options.seed,
    poolSeed: options.poolSeed,
    variant: options.variant,
    avoidLureIds: options.avoidLureIds,
    avoidFlyIds: options.avoidFlyIds,
  });

  return shapeDailyPicksResponse({
    result,
    seed: options.seed,
  });
}
