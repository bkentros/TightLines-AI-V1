import { outlook } from "../_shared/howFishingEngine/winter/model.ts";
import { nextMidnightInTimeZoneMs } from "../../../lib/forecastSnapshot.ts";
/**
 * how-fishing — Supabase Edge Function
 *
 * Rebuild path: single daily full-day report via howFishingEngine.
 * Contexts: freshwater_lake_pond | freshwater_river | coastal | coastal_flats_estuary
 * No 7-day weekly path. No exact timing windows. No V2/V3 engine.
 */

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildEngineLedSummaryLine,
  buildSharedEngineRequestFromEnvData,
  type EngineContext,
  type HowsFishingReport,
  runHowFishingReport,
} from "../_shared/howFishingEngine/index.ts";
import {
  checkUserRateLimit,
  rateLimitExceededResponse,
} from "../_shared/rateLimit.ts";
import { resolveServerSubscriptionTier } from "../_shared/appAccess.ts";
import {
  FREE_TRIAL_PROFILE_SELECT,
  type FreeTrialProfileRow,
  freeTodayBiteFullTrialAvailable,
  markFreeTodayBiteFullUsed,
} from "../_shared/freeTrialAccess.ts";

const VALID_CONTEXTS: EngineContext[] = [
  "freshwater_lake_pond",
  "freshwater_river",
  "coastal",
  "coastal_flats_estuary",
];
const HOW_FISHING_RATE_LIMITS = [
  { windowSeconds: 60, maxRequests: 30 },
  { windowSeconds: 86400, maxRequests: 300 },
];

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-user-token",
  };
}

function locationLocalMidnightIso(timezone: string, now = new Date()): string {
  return new Date(nextMidnightInTimeZoneMs(timezone, now.getTime())).toISOString();
}

function extractTimezone(envData: Record<string, unknown>): string {
  if (typeof envData.timezone === "string" && envData.timezone.length > 0) {
    return envData.timezone;
  }
  return "America/New_York";
}

function localDateInTz(timezone: string, d = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function trialMarkFailedResponse(): Response {
  return new Response(
    JSON.stringify({
      error: "trial_mark_failed",
      message:
        "We built your read but could not save your free trial status. Please try again.",
    }),
    {
      status: 503,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    },
  );
}

async function finalizeFreeTodayBiteTrial(params: {
  supabase: { from: (table: string) => any };
  userId: string;
  tier: string;
  isTodayRead: boolean;
  profile: FreeTrialProfileRow | null;
}): Promise<Response | null> {
  if (params.tier !== "free" || !params.isTodayRead) return null;
  if (!freeTodayBiteFullTrialAvailable(params.profile)) return null;
  try {
    await markFreeTodayBiteFullUsed(params.supabase, params.userId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "trial_mark_failed";
    console.error("[how-fishing] free today bite trial mark failed", message);
    return trialMarkFailedResponse();
  }
  return null;
}

function normalizeSurfaceText(text: string | null | undefined): string | null {
  if (!text) return null;
  return text.replace(/\s+/g, " ").trim();
}

function limitReportForFree(report: HowsFishingReport): HowsFishingReport {
  return {
    ...report,
    drivers: [],
    suppressors: [],
    actionable_tip:
      "Upgrade to Angler for bite factors, timing windows, field strategy, and forecast reads.",
    actionable_tip_tag: "strategy_field_plan",
    daypart_note: null,
    daypart_preset: null,
    highlighted_periods: undefined,
    timing_debug: undefined,
    freshwater_timing_plan: undefined,
    timing_insight: null,
    solunar_note: null,
    data_coverage_notes: undefined,
    normalized_debug: undefined,
    condition_context: undefined,
  };
}

function isCoastalEnv(envData: Record<string, unknown>): boolean {
  if (envData.coastal === true) return true;
  if (
    typeof envData.nearest_tide_station_id === "string" &&
    envData.nearest_tide_station_id.length > 0
  ) {
    return true;
  }
  if (
    envData.tides_available === true && envData.tides &&
    typeof envData.tides === "object"
  ) {
    return true;
  }
  return false;
}

function isCoastalContext(context: EngineContext): boolean {
  return context === "coastal" || context === "coastal_flats_estuary";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  const userToken = req.headers.get("x-user-token");
  const authHeader = req.headers.get("Authorization");
  const token = userToken ||
    (authHeader ? authHeader.replace("Bearer ", "") : null);
  if (!token) {
    return new Response(
      JSON.stringify({ error: "Missing authentication token" }),
      {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser(
    token,
  );
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }
  const userId = user.id;

  const rateLimit = await checkUserRateLimit(supabase, {
    userId,
    feature: "how_fishing",
    rules: HOW_FISHING_RATE_LIMITS,
  });
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit, corsHeaders());
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }

  const lat = Number(body.latitude);
  const lon = Number(body.longitude);
  if (isNaN(lat) || lat < -90 || lat > 90) {
    return new Response(JSON.stringify({ error: "Invalid latitude" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }
  if (isNaN(lon) || lon < -180 || lon > 180) {
    return new Response(JSON.stringify({ error: "Invalid longitude" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }

  if (body.mode === "weekly_overview") {
    return new Response(
      JSON.stringify({
        error: "weekly_overview_removed",
        message:
          "7-day forecast reports are not available in this app version.",
      }),
      {
        status: 410,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }

  // ─── Shared setup: subscription, usage, env ───
  const { data: profile } = await supabase
    .from("profiles")
    .select(FREE_TRIAL_PROFILE_SELECT)
    .eq("id", userId)
    .single<FreeTrialProfileRow>();
  const tier = resolveServerSubscriptionTier(
    profile?.subscription_tier,
    user.email,
  );

  const billingPeriod = new Date().toISOString().slice(0, 7);
  const { data: usageRow } = await supabase
    .from("usage_tracking")
    .select("id, total_cost_usd, call_count")
    .eq("user_id", userId)
    .eq("billing_period", billingPeriod)
    .maybeSingle();
  const currentCost = Number(
    (usageRow as { total_cost_usd?: number } | null)?.total_cost_usd ?? 0,
  );

  if (!body.env_data || typeof body.env_data !== "object") {
    return new Response(
      JSON.stringify({
        error: "missing_env_data",
        message: "env_data is required",
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }
  let envData = body.env_data as Record<string, unknown>;

  // target_date marks a report opened from the 7-day strip, including day 0 ("Today").
  // day_offset is still used to select the correct forecast-day arrays inside the engine.
  const dayOffset = typeof body.day_offset === "number" && body.day_offset > 0
    ? Math.min(Math.floor(body.day_offset), 6)
    : 0;
  const targetDateStr =
    typeof body.target_date === "string" && body.target_date.length === 10
      ? body.target_date
      : null;
  const useForecastSnapshot = body.use_forecast_snapshot === true;
  const todayAtLocation = localDateInTz(extractTimezone(envData));
  const dayInSnapshot = Array.isArray(envData.forecast_daily)
    ? envData.forecast_daily[dayOffset]?.date
    : null;
  const isTodayRead = dayOffset === 0 &&
    (targetDateStr == null || targetDateStr === todayAtLocation);
  if (!useForecastSnapshot) {
    return new Response(
      JSON.stringify({
        error: "canonical_snapshot_required",
        message:
          "A shared daily conditions snapshot is required to build this report. Please refresh and try again.",
      }),
      {
        status: 409,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }
  if (typeof dayInSnapshot === "string" &&
      dayInSnapshot !== (targetDateStr ?? todayAtLocation)) {
    return new Response(
      JSON.stringify({
        error: "forecast_date_mismatch",
        message: "The local forecast day changed. Refresh to load the matching outlook.",
      }),
      {
        status: 409,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }
  if (tier === "free" && !isTodayRead) {
    return new Response(
      JSON.stringify({
        error: "subscription_required",
        message: "Subscribe to use forecast reads",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }
  // Free tier: one full today report ever; every later calendar day is partial-only.
  const limitedAccess = tier === "free" &&
    isTodayRead &&
    !freeTodayBiteFullTrialAvailable(profile);

  const coastalAllowed = isCoastalEnv(envData);

  const timezone = extractTimezone(envData);
  const localDate = targetDateStr ?? localDateInTz(timezone);

  const locationName =
    typeof body.location_name === "string" && body.location_name.length > 0
      ? body.location_name
      : typeof body.city === "string" && body.city.length > 0
      ? body.city
      : null;
  const timestampUtc = new Date().toISOString();
  // Forecast reports expire at the target day's midnight; today's expire at local midnight
  const cacheExpiresAt = locationLocalMidnightIso(timezone);

  // ─── Helper: generate a single report for a given context ───
  async function generateSingleReport(ctx: EngineContext): Promise<{
    report: HowsFishingReport;
    inT: number;
    outT: number;
  }> {
    const sharedReq = buildSharedEngineRequestFromEnvData(
      lat,
      lon,
      localDate,
      timezone,
      ctx,
      envData,
      dayOffset,
      useForecastSnapshot && dayOffset === 0
        ? { useCalendarDayProfileForToday: true }
        : undefined,
    );
    const report = runHowFishingReport(sharedReq);
    const surfaced: HowsFishingReport = {
      ...report,
      summary_line: outlook(sharedReq) ? report.summary_line :
        normalizeSurfaceText(buildEngineLedSummaryLine(report, locationName)) ??
          report.summary_line,
      actionable_tip: normalizeSurfaceText(report.actionable_tip) ??
        report.actionable_tip,
      timing_insight: normalizeSurfaceText(report.timing_insight) ?? null,
      solunar_note: normalizeSurfaceText(report.solunar_note) ?? null,
      drivers: report.drivers.map((d) => ({
        ...d,
        label: normalizeSurfaceText(d.label) ?? d.label,
      })),
      suppressors: report.suppressors.map((s) => ({
        ...s,
        label: normalizeSurfaceText(s.label) ?? s.label,
      })),
    };
    return { report: surfaced, inT: 0, outT: 0 };
  }

  // ─── Helper: track usage (insert or update) ───
  async function trackUsage(
    actualCostUsd: number,
    payload: Record<string, unknown>,
  ) {
    await supabase.from("ai_sessions").insert({
      user_id: userId,
      session_type: "fishing_now",
      input_payload: payload,
      response_payload: null, // stored separately for multi to save space
      token_cost_usd: actualCostUsd,
    });
    if ((usageRow as { id?: string } | null)?.id) {
      const prevCallCount = Number(
        (usageRow as { call_count?: number } | null)?.call_count ?? 0,
      );
      await supabase
        .from("usage_tracking")
        .update({
          total_cost_usd: currentCost + actualCostUsd,
          call_count: prevCallCount + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", (usageRow as { id: string }).id);
    } else {
      await supabase.from("usage_tracking").insert({
        user_id: userId,
        billing_period: billingPeriod,
        total_cost_usd: actualCostUsd,
        call_count: 1,
      });
    }
  }

  // ═══════════════════════════════════════════════════
  // MULTI MODE — generate reports for multiple contexts
  // ═══════════════════════════════════════════════════
  if (body.mode === "multi") {
    const rawContexts = body.contexts;
    if (!Array.isArray(rawContexts) || rawContexts.length === 0) {
      return new Response(
        JSON.stringify({
          error: "invalid_contexts",
          message: "contexts must be a non-empty array",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders() },
        },
      );
    }
    const requestedContexts = rawContexts.filter((c: unknown) =>
      typeof c === "string" && VALID_CONTEXTS.includes(c as EngineContext)
    ) as EngineContext[];
    if (requestedContexts.length === 0) {
      return new Response(
        JSON.stringify({
          error: "invalid_contexts",
          message: `Each context must be one of: ${VALID_CONTEXTS.join(", ")}`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders() },
        },
      );
    }
    const disallowedContexts = requestedContexts.filter((ctx) =>
      isCoastalContext(ctx) && !coastalAllowed
    );
    const contexts = requestedContexts.filter((ctx) =>
      !disallowedContexts.includes(ctx)
    );
    if (contexts.length === 0) {
      return new Response(
        JSON.stringify({
          error: "inland_location",
          message:
            "Coastal reports are only available for locations the environment service classifies as coastal.",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders() },
        },
      );
    }

    // Generate reports sequentially (safe for rate limits)
    const reports: Record<string, {
      feature: "hows_fishing_rebuild_v1";
      generated_at: string;
      cache_expires_at: string;
      access_tier: "free_limited" | "angler";
      engine_context: EngineContext;
      report: HowsFishingReport;
      usage: {
        input_tokens: number;
        output_tokens: number;
        token_cost_usd: number;
      };
    }> = {};
    const failedContexts: string[] = [];
    let totalInT = 0;
    let totalOutT = 0;

    for (const ctx of contexts) {
      try {
        const { report, inT, outT } = await generateSingleReport(ctx);
        totalInT += inT;
        totalOutT += outT;
        reports[ctx] = {
          feature: "hows_fishing_rebuild_v1",
          generated_at: timestampUtc,
          cache_expires_at: cacheExpiresAt,
          access_tier: limitedAccess ? "free_limited" : "angler",
          engine_context: ctx,
          report: limitedAccess ? limitReportForFree(report) : report,
          usage: { input_tokens: inT, output_tokens: outT, token_cost_usd: 0 },
        };
      } catch (e) {
        console.error("[how-fishing] generateSingleReport failed:", ctx, e);
        failedContexts.push(ctx);
      }
    }

    const totalCost = 0;
    const multiBundle = {
      feature: "hows_fishing_rebuild_v1" as const,
      mode: "multi" as const,
      generated_at: timestampUtc,
      cache_expires_at: cacheExpiresAt,
      access_tier: limitedAccess ? "free_limited" as const : "angler" as const,
      contexts,
      reports,
      ...(failedContexts.length > 0 || disallowedContexts.length > 0
        ? { failed_contexts: [...failedContexts, ...disallowedContexts] }
        : {}),
      usage: {
        input_tokens: totalInT,
        output_tokens: totalOutT,
        token_cost_usd: totalCost,
      },
    };

    await trackUsage(totalCost, {
      latitude: lat,
      longitude: lon,
      mode: "multi",
      contexts,
    });

    if (tier === "free" && isTodayRead && freeTodayBiteFullTrialAvailable(profile)) {
      const trialError = await finalizeFreeTodayBiteTrial({
        supabase,
        userId,
        tier,
        isTodayRead,
        profile,
      });
      if (trialError) return trialError;
    }

    return new Response(JSON.stringify(multiBundle), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders() },
    });
  }

  // ═══════════════════════════════════════════════════
  // SINGLE MODE — existing single-context path
  // ═══════════════════════════════════════════════════
  const rawCtx = body.engine_context ?? body.environment_mode;
  const ctxStr = typeof rawCtx === "string" ? rawCtx : "";
  let context: EngineContext;
  if (ctxStr === "freshwater_lake_pond" || ctxStr === "freshwater_lake") {
    context = "freshwater_lake_pond";
  } else if (ctxStr === "freshwater_river") {
    context = "freshwater_river";
  } else if (
    ctxStr === "coastal" || ctxStr === "saltwater" || ctxStr === "brackish"
  ) {
    context = "coastal";
  } else if (VALID_CONTEXTS.includes(ctxStr as EngineContext)) {
    context = ctxStr as EngineContext;
  } else {
    return new Response(
      JSON.stringify({
        error: "invalid_engine_context",
        message: `engine_context must be one of: ${
          VALID_CONTEXTS.join(", ")
        } (legacy saltwater/brackish map to coastal inshore)`,
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }

  if (isCoastalContext(context) && !coastalAllowed) {
    return new Response(
      JSON.stringify({
        error: "inland_location",
        message:
          "Coastal reports are only available for locations the environment service classifies as coastal.",
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders() },
      },
    );
  }

  const { report: singleReport, inT: singleInT, outT: singleOutT } =
    await generateSingleReport(context);
  const singleCost = 0;

  const responseBundle = {
    feature: "hows_fishing_rebuild_v1" as const,
    generated_at: timestampUtc,
    cache_expires_at: cacheExpiresAt,
    access_tier: limitedAccess ? "free_limited" as const : "angler" as const,
    engine_context: context,
    report: limitedAccess ? limitReportForFree(singleReport) : singleReport,
    usage: {
      input_tokens: singleInT,
      output_tokens: singleOutT,
      token_cost_usd: singleCost,
    },
  };

  await trackUsage(singleCost, {
    latitude: lat,
    longitude: lon,
    engine_context: context,
  });

  if (tier === "free" && isTodayRead && freeTodayBiteFullTrialAvailable(profile)) {
    const trialError = await finalizeFreeTodayBiteTrial({
      supabase,
      userId,
      tier,
      isTodayRead,
      profile,
    });
    if (trialError) return trialError;
  }

  return new Response(JSON.stringify(responseBundle), {
    status: 200,
    headers: { "Content-Type": "application/json", ...corsHeaders() },
  });
});
