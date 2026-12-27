// Offline setup check. Avoid offering a combination that the real daily
// selector cannot resolve, including the two interpolated month anchors.
import { seasonalBracket } from "../../../supabase/functions/_shared/howFishingEngine/config/seasonalInterpolation.ts";
import { isSpeciesValidForState } from "../../../supabase/functions/_shared/recommenderEngine/config/stateSpeciesGating.ts";
import {
  DailyPicksSeasonalRowMissingError,
  resolveDailyPicksSeasonalRow,
} from "../../../supabase/functions/_shared/recommenderEngine/dailyPicks/resolveDailyPicksSeasonalRow.ts";
import type { RecommenderRequest } from "../../../supabase/functions/_shared/recommenderEngine/contracts/input.ts";
import { season } from "../candidate.ts";

export function winterAvailability(
  { location, species, context }: Pick<
    RecommenderRequest,
    "location" | "species" | "context"
  >,
) {
  if (
    !season(location.local_date, location.region_key) ||
    !context.startsWith("freshwater_")
  ) return "unchanged";
  if (
    !["smallmouth_bass", "largemouth_bass", "river_trout", "pike_musky"]
      .includes(species) ||
    !isSpeciesValidForState(location.state_code, species, context)
  ) return "unsupported";
  const bracket = seasonalBracket(location.local_date);
  try {
    for (const month of new Set([location.month, bracket.from, bracket.to])) {
      resolveDailyPicksSeasonalRow({
        month,
        species,
        water_type: context,
        region_key: location.region_key,
      });
    }
    return "available";
  } catch (e) {
    if (e instanceof DailyPicksSeasonalRowMissingError) {
      return "missing seasonal data";
    }
    throw e;
  }
}
