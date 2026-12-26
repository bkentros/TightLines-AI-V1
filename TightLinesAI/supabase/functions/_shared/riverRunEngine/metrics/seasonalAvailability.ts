import type { RiverRunProfile } from "../types.ts";
import { compareLocalDates, type DateWindow } from "./dateWindow.ts";
import { resolveRunStage } from "../scoring/runStage.ts";

const MICHIGAN_WINTER_STEELHEAD_RIVERS = [
  "pere_marquette",
  "big_manistee",
  "muskegon",
  "st_joseph",
  "grand",
  "betsie",
  "bear_creek_manistee",
  "rogue_mi",
  "platte",
  "white",
];

const FALL_TO_WINTER_RUN_IDS = new Set([
  ...MICHIGAN_WINTER_STEELHEAD_RIVERS.map((riverId) =>
    `${riverId}_fall_steelhead`
  ),
  "milwaukee_fall_steelhead",
  "milwaukee_fall_brown_trout",
  "sheboygan_fall_steelhead",
  "sheboygan_fall_brown_trout",
  "root_fall_steelhead",
  "root_fall_brown_trout",
  "kewaunee_river_fall_steelhead",
  "kewaunee_river_fall_brown_trout",
  "manitowoc_fall_steelhead",
  "manitowoc_fall_brown_trout",
]);

export function resolvePushWatchEndDate(
  runId: string,
  window: Pick<DateWindow, "endDate" | "taperingEndDate">,
  endAtTaper: boolean,
): string {
  return endAtTaper && !FALL_TO_WINTER_RUN_IDS.has(runId)
    ? window.taperingEndDate
    : window.endDate;
}

/** Only fall reports with a winter handoff can watch past tapering. */
export function isPushWatchEndingDate(
  runId: string,
  window: Pick<DateWindow, "endDate" | "taperingEndDate">,
  localDate: string,
): boolean {
  return localDate > window.taperingEndDate &&
    localDate <= resolvePushWatchEndDate(runId, window, true);
}

/**
 * Winter profiles are intentionally absent outside their exact
 * seasonal window. Other run types retain their established availability
 * behavior until they receive an explicit seasonal-release contract.
 */
export function isRunSeasonallyActive(
  run: RiverRunProfile,
  localDate: string,
): boolean {
  const stage = resolveRunStage(run, localDate);
  if (
    run.season === "winter" &&
    (run.runType === "holding" || run.runType === "winter_run")
  ) {
    return stage.stage !== "pre_run" && stage.stage !== "post_run";
  }
  if (
    run.season === "fall" &&
    (run.handoff || FALL_TO_WINTER_RUN_IDS.has(run.runId))
  ) {
    return compareLocalDates(localDate, stage.window.endDate) <= 0;
  }
  return true;
}
