import { DAYPART_BUCKET_RANGES } from "../supabase/functions/_shared/howFishingEngine/timing/daypartHourly";

// Windows use local minutes with an exclusive end. A tile marks a period
// containing a pick. The exact fishing hours appear below the tiles.
export function freshwaterTileHighlights(
  windows: readonly { start: number; end: number }[],
): boolean[] {
  return DAYPART_BUCKET_RANGES.map(([first, last]) =>
    windows.some(({ start, end }) =>
      Math.max(start, first * 60) < Math.min(end, (last + 1) * 60)
    )
  );
}
