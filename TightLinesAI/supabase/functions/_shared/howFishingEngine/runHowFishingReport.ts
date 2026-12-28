import { freshwaterWeatherRegime, outlook } from "./winter/model.ts";
import { DAYPART_BUCKET_RANGES } from "./timing/daypartHourly.ts";
import type { DaypartFlags } from "./timing/timingTypes.ts";
import { buildFreshwaterTimingPlan, remainingFreshwaterWindows } from "./timing/freshwaterWindows.ts";
import type {
  HowsFishingReport,
  SharedEngineRequest,
} from "./contracts/mod.ts";
import { DISPLAY_CONTEXT_LABEL } from "./contracts/mod.ts";
import { analyzeSharedConditions } from "./analyzeSharedConditions.ts";

/**
 * Same numeric score as `runHowFishingReport(req).score`.
 * Skips timing, tips, summary, and rich condition context — use for bulk / edge limits.
 */
export function runHowFishingScoreOnly(req: SharedEngineRequest): number {
  return analyzeSharedConditions(req).scored.score;
}
import {
  buildReportSummaryLine,
  type ReportSummaryInput,
} from "./summary/summaryLine.ts";
import { buildActionableTip } from "./tips/buildTips.ts";
import {
  buildDeterministicSolunarNote,
  buildDeterministicTimingInsight,
} from "./narration/polishSafeSurfaceCopy.ts";
import { buildFactorSurfaceLabel } from "./summary/factorSurfaceLabels.ts";
import type { ActiveVariableScore } from "./score/types.ts";

function reliabilityNote(tier: "high" | "medium" | "low"): string | null {
  if (tier === "high") return null;
  if (tier === "medium") {
    return "Today's outlook is still usable, but the read is a little broader than the cleanest cases.";
  }
  return "Today's read is broader than usual because some key inputs were limited.";
}

function toSummaryFactor(
  c: ActiveVariableScore,
  conditionContext: NonNullable<HowsFishingReport["condition_context"]>,
): ReportSummaryInput["drivers"][number] {
  const normVar = conditionContext.normalized_variable_scores.find((v) =>
    v.variable_key === c.key
  );
  return {
    variable: c.key,
    weightedContribution: c.weightedContribution,
    normalizedScore: c.score,
    engineLabel: normVar?.engine_label,
    temperatureBreakdown: normVar?.temperature_breakdown ?? null,
  };
}

function report(
  req: SharedEngineRequest,
): HowsFishingReport {
  const analysis = analyzeSharedConditions(req);
  const { norm, scored, timing, condition_context } = analysis;
  const reliability = norm.reliability;
  const limitedData = reliability !== "high" ||
    norm.missing_variables.length > 0 ||
    norm.data_gaps.length > 0;
  const copySeed = [
    req.context,
    req.region_key,
    req.local_date,
    `${req.latitude.toFixed(4)},${req.longitude.toFixed(4)}`,
    scored.band,
    String(scored.score),
    scored.drivers[0]?.key ?? "none",
    scored.suppressors[0]?.key ?? "none",
  ].join("|");
  // ── Tactical tip (no timing language) ──────────────────────────────────
  const tip = buildActionableTip(
    req.context,
    scored.drivers[0],
    scored.suppressors[0],
    norm.normalized,
    copySeed,
    {
      band: scored.band,
      limitedData,
      weatherSignals: {
        storm_risk_later_today: req.environment.storm_risk_later_today,
        rain_risk_later_today: req.environment.rain_risk_later_today,
        heavy_rain_later_today: req.environment.heavy_rain_later_today,
        storm_window_start_local_hour:
          req.environment.storm_window_start_local_hour,
        max_precip_probability_pct: req.environment.max_precip_probability_pct,
        active_precip_now: req.environment.active_precip_now,
        precip_rate_now_in_per_hr: req.environment.precip_rate_now_in_per_hr,
      },
    },
  );

  // ── Timing engine (parallel lane to scoring) ──────────────────────────
  const drivers: HowsFishingReport["drivers"] = scored.drivers.map((c) => ({
    variable: c.key,
    label: buildFactorSurfaceLabel(
      c.key,
      req.context,
      norm.normalized,
      "positive",
      `${copySeed}|driver|${c.key}`,
    ),
    effect: "positive" as const,
  }));
  const suppressors: HowsFishingReport["suppressors"] = scored.suppressors
    .map((c) => ({
      variable: c.key,
      label: buildFactorSurfaceLabel(
        c.key,
        req.context,
        norm.normalized,
        "negative",
        `${copySeed}|suppressor|${c.key}`,
      ),
      effect: "negative" as const,
    }));

  const summaryDrivers: ReportSummaryInput["drivers"] = scored.drivers.map((
    c,
  ) => toSummaryFactor(c, condition_context));
  const summarySuppressors: ReportSummaryInput["suppressors"] = scored
    .suppressors.map((c) => toSummaryFactor(c, condition_context));

  const timingPlan = req.context === "freshwater_lake_pond" ||
      req.context === "freshwater_river"
    ? buildFreshwaterTimingPlan(req.environment, freshwaterWeatherRegime(req))
    : undefined;
  const reportWindows = timingPlan ? remainingFreshwaterWindows(timingPlan, 0) : [];
  // Older clients render whole fixed buckets. A partial window only belongs
  // on the daylight-aware display, especially when it ends at a weather hazard.
  const usesHourlyTiming = timingPlan && req.environment.freshwater_timing_hours != null;
  const reportHighlights = usesHourlyTiming
    ? DAYPART_BUCKET_RANGES.map(([first, last]) =>
      reportWindows.some((window) =>
        window.start <= first * 60 && window.end >= (last + 1) * 60
      )
    ) as DaypartFlags
    : timing.highlighted_periods;
  const baseReport: HowsFishingReport = {
    context: req.context,
    display_context_label: DISPLAY_CONTEXT_LABEL[req.context],
    location: {
      latitude: req.latitude,
      longitude: req.longitude,
      state_code: req.state_code,
      region_key: req.region_key,
      timezone: req.local_timezone,
      local_date: req.local_date,
    },
    score: scored.score,
    band: scored.band,
    summary_line: buildReportSummaryLine({
      band: scored.band,
      score: scored.score,
      context: req.context,
      reliability,
      limitedData,
      drivers: summaryDrivers,
      suppressors: summarySuppressors,
      seed: copySeed,
    }),
    drivers,
    suppressors,
    actionable_tip: tip.actionable_tip,
    actionable_tip_tag: tip.actionable_tip_tag,

    // ── Timing fields from the new timing engine ─────────────────────────
    daypart_note: usesHourlyTiming ? null : timing.daypart_note,
    daypart_preset: usesHourlyTiming ? null : timing.daypart_preset,
    timing_strength: timing.timing_strength,
    highlighted_periods: reportHighlights,
    timing_debug: {
      family_id: timing.trace.family_id,
      ...(timing.trace.family_id_secondary != null
        ? { family_id_secondary: timing.trace.family_id_secondary }
        : {}),
      ...(timing.trace.month_blend_t != null
        ? { month_blend_t: timing.trace.month_blend_t }
        : {}),
      anchor_driver: timing.anchor_driver,
      primary_driver: timing.trace.primary_driver,
      primary_qualified: timing.trace.primary_qualified,
      secondary_driver: timing.trace.secondary_driver,
      secondary_qualified: timing.trace.secondary_qualified,
      secondary_role: timing.trace.secondary_role,
      fallback_used: timing.fallback_used,
      selection_reason: timing.trace.selection_reason,
    },

    reliability,
    reliability_note: reliabilityNote(reliability),
    ...(req.data_coverage.source_notes?.length
      ? { data_coverage_notes: [...req.data_coverage.source_notes] }
      : {}),
    normalized_debug: {
      available_variables: norm.available_variables,
      missing_variables: norm.missing_variables,
      data_gaps: norm.data_gaps.map((g) => ({
        variable_key: g.variable_key,
        reason: g.reason,
      })),
    },
    condition_context: {
      ...condition_context,
    },
  };

  return {
    ...baseReport,
    ...(timingPlan ? { freshwater_timing_plan: timingPlan } : {}),
    timing_insight: timingPlan
      ? reportWindows.length
        ? "See the highlighted windows for the strongest forecast periods."
        : "No clear best window."
      : buildDeterministicTimingInsight(baseReport),
    solunar_note: buildDeterministicSolunarNote(baseReport),
  };
}

export function runHowFishingReport(req: SharedEngineRequest) {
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
  r.summary_line = ["Open-water outlook.", reason, flow].filter(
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
  // Keep specific storm, rain, wind and data-quality instructions ahead of seasonal tactics.
  const preserveTip = req.environment.storm_risk_later_today ||
    req.environment.heavy_rain_later_today || req.environment.rain_risk_later_today ||
    ["strategy_visibility", "strategy_control", "strategy_data_limited"].includes(r.actionable_tip_tag ?? "");
  if (!preserveTip) {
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
  }
  const plan = r.freshwater_timing_plan;
  if (plan && req.environment.freshwater_timing_hours != null) {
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
