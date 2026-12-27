// Final presentation adapter for offline reports. In production this would run
// after the edge summary formatter, which otherwise replaces summary_line.
import { runHowFishingReport as report } from "../../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
export { runHowFishingScoreOnly } from "../../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
import { remainingFreshwaterWindows } from "../../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows.ts";
import { buildSharedEngineRequestForRecommender } from "../../../supabase/functions/_shared/recommenderEngine/sharedAnalysis.ts";
import { runDailyPicksSurface as picks } from "../../../supabase/functions/_shared/recommenderEngine/dailyPicks/runDailyPicksSurface.ts";
import { outlook } from "./model.ts";
import type { Request } from "./water.ts";

export function runHowFishingReport(req: Request) {
  const r = report(req), w = outlook(req);
  if (!w) return r;
  const measured = w.water;
  const restricted = w.flowStress > .5 || w.shock > .65;
  const cautious = r.score < 65 || restricted;
  const note = measured
    ? `Water at ${w.gauge!.station} measured ${measured.value.toFixed(1)}°F.`
    : w.sparse
    ? "The recent temperature record is incomplete."
    : w.lag > .55
    ? (w.river
      ? "A brief warm spell may have little effect on this reach."
      : "The lake may still be cold after a brief warm spell.")
    : w.cold > .55
    ? "Recent cold favors a slower approach."
    : "This estimate uses recent air temperatures.";
  const flow = w.gauge?.disrupted
    ? "Measured flow is high or rising quickly."
    : w.gauge?.low
    ? "Measured flow is below the local range."
    : w.gauge?.stable
    ? "Measured flow is steady within the local range."
    : w.melt > .5
    ? "A thaw and recent precipitation could increase runoff."
    : "";
  const caution = measured
    ? "Water readings describe this location only."
    : "Water temperature and ice cover are unconfirmed.";
  const reason = r.freshwater_timing_plan?.storm
    ? "Storms limit the available fishing windows."
    : r.freshwater_timing_plan?.strong_wind
    ? "Strong winds narrow the available windows."
    : w.shock > .65
    ? "Water temperature has shifted sharply."
    : note;
  r.summary_line = [r.band + " open-water outlook.", reason, flow].filter(
    Boolean,
  ).join(" ");
  r.reliability_note = [
    r.reliability_note,
    caution,
    w.confidence === "limited" ? "Treat the estimate as tentative." : "",
  ].filter(Boolean).join(" ");
  if (w.confidence === "limited" && r.reliability === "high") {
    r.reliability = "medium";
  }
  if (r.condition_context) {
    r.condition_context.thermal_air_narration_plain = measured ? null : note;
    // Unbound coastal sensor values must never appear as observed freshwater.
    r.condition_context.environment_snapshot.measured_water_temp_f =
      measured?.value ?? null;
    r.condition_context.environment_snapshot.measured_water_temp_24h_ago_f =
      measured?.prior ?? null;
    r.condition_context.environment_snapshot.measured_water_temp_72h_ago_f =
      null;
    r.condition_context.environment_snapshot.measured_water_temp_source =
      measured ? w.gauge!.station : null;
  }
  for (const f of [...r.drivers, ...r.suppressors]) {
    if (f.variable === "temperature_condition") {
      f.label = measured
        ? note
        : f.effect === "positive"
        ? "Sustained air temperatures support the outlook."
        : "Recent temperatures narrow the opportunity.";
    }
    if (f.variable === "runoff_flow_disruption") {
      f.label = flow ||
        (f.effect === "positive"
          ? "Recent precipitation suggests limited runoff."
          : "Recent precipitation suggests possible runoff disruption.");
    }
  }
  if (cautious) {
    r.actionable_tip_tag = w.river
      ? "strategy_water_movement"
      : "strategy_patient_plan";
    r.actionable_tip = w.river
      ? restricted
        ? "Check the current before choosing a spot. Focus on sheltered edges with less push."
        : "Try a slower seam next to deeper water. Allow extra time for each drift."
      : "Start along a deeper break. Pause between movements and change depth before speeding up.";
  } else {
    r.actionable_tip_tag = "strategy_field_plan";
    r.actionable_tip = w.river
      ? "Compare a current seam with the softer edge behind it. Repeat the drift that draws a response."
      : "Check a depth change near cover. Vary the pause before switching spots.";
  }
  const plan = r.freshwater_timing_plan;
  if (plan) {
    const windows = remainingFreshwaterWindows(plan, 0);
    r.timing_insight = windows.length
      ? (cautious
        ? "The highlighted periods are relative opportunities within a challenging day."
        : "The highlighted periods have the strongest hourly support.")
      : plan.forecast_gap || !plan.daylight_available
      ? "Hourly coverage is too limited to select a window."
      : "No clear best window.";
    if (!windows.length) {
      r.highlighted_periods = [false, false, false, false];
      r.daypart_note = null;
      r.daypart_preset = null;
      r.timing_strength = "fair_default";
    }
  }
  return r;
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
