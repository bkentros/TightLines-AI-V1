import { outlook } from "../../howFishingEngine/winter/model.ts";
import { seasonalBracket } from "../../howFishingEngine/config/seasonalInterpolation.ts";
import { smoothWeatherTransition } from "../../howFishingEngine/score/engineScoreMath.ts";
import type { SharedConditionAnalysis } from "../../howFishingEngine/analyzeSharedConditions.ts";
import type { RecommenderRequest } from "../contracts/input.ts";
import { analyzeRecommenderConditions, buildSharedEngineRequestForRecommender } from "../sharedAnalysis.ts";
import { resolveDailyPicksSeasonalRow } from "./resolveDailyPicksSeasonalRow.ts";
import { runDailyPicksEngine } from "./runDailyPicksEngine.ts";
import {
  type DailyPicksFutureResponse,
  shapeDailyPicksResponse,
} from "./shapeDailyPicksResponse.ts";
import type { DailyPicksVariant } from "./selectDailyPicks.ts";

function picks(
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

export function runDailyPicksSurface(...args: Parameters<typeof picks>) {
  const r = picks(...args);
  const w = outlook(buildSharedEngineRequestForRecommender(args[0]));
  if (!w) return r;
  const summary = r.scenario_summary;
  if (w.confidence === "limited" && summary.confidence === "high") {
    summary.confidence = "medium";
  }
  const limited = summary.activity_level === "suppressed" || w.cold > .65 ||
    w.flowStress > .5;
  if (limited) {
    for (const p of Object.values(r.picks)) {
      if (p.is_surface) {
        p.why_chosen =
          "Keep this as a backup for visible surface feeding during a supported window.";
        continue;
      }
      const zone = p.column === "bottom"
        ? "near the bottom"
        : p.column === "mid"
        ? "at mid-depth"
        : "above the cover";
      const location = w.river
        ? "along a slower current seam"
        : "along a depth change";
      const purpose = p.primary_pace === "slow"
        ? "keeps the presentation in reach longer"
        : p.primary_pace === "fast"
        ? "can test for a short reaction bite"
        : "helps you check for following fish";
      p.why_chosen = `${p.display_name} ${purpose} ${zone} ${location}.`;
      // Keep the actual retrieve instructions and species-specific profile.
      p.how_to_fish += w.river
        ? " Try a short pass along the slower edge first."
        : " Compare two depths before changing spots.";
    }
  }
  return r;
}
