import { deepStrictEqual } from "node:assert";
import { freshwaterTileHighlights } from "../lib/freshwaterTimingTiles";
import { remainingFreshwaterWindows } from "../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows";

const none = [false, false, false, false];
deepStrictEqual(freshwaterTileHighlights([]), none);
deepStrictEqual(freshwaterTileHighlights([{ start: 420, end: 660 }]), [false, true, false, false]);
deepStrictEqual(freshwaterTileHighlights([{ start: 630, end: 705 }]), [false, true, true, false]);

const plan = {
  storm: false, strong_wind: false, forecast_gap: false, daylight_available: true,
  slots: [
    { start: 330, end: 410, quality: 1 },
    { start: 720, end: 780, quality: 0 },
    { start: 1080, end: 1140, quality: 1 },
  ],
};
deepStrictEqual(freshwaterTileHighlights(remainingFreshwaterWindows(plan, 0)), [true, false, false, true]);
deepStrictEqual(freshwaterTileHighlights(remainingFreshwaterWindows(plan, 420)), [false, false, false, true]);
deepStrictEqual(freshwaterTileHighlights(remainingFreshwaterWindows(plan, 420, [{ start: 1080, end: 1140 }])), none);
deepStrictEqual(freshwaterTileHighlights(remainingFreshwaterWindows(plan, 1440)), none);
