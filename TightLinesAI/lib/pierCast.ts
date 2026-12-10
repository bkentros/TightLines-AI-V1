import { captureAnalytics } from "./analytics";
import { getValidAccessToken } from "./supabase";
import type {
  PierCastCatalogResponse,
  PierCastMapFoundationResponse,
  PierCastSpeciesId,
  PierCastV3ReviewOutlookResponse,
} from "./pierCastContracts";
import type {
  PierCastConditionsMapResponseV4,
  PierCastConditionsCatalogResponseV4,
  PierCastCityReportReadV4,
  PierCastLeaderboardResponseV4,
  PierCastObservedTemperatureMapResponseV1,
  PierCastSavedReportEnvelopeV4,
  PierCastSavedReportReadV4,
} from "./pierCastConditionsV4";
import {
  validatePierCastConditionsCatalog,
  validatePierCastConditionsLeaderboard,
  validatePierCastConditionsMap,
  validatePierCastMapFoundation,
  validatePierCastObservedTemperatureMap,
  validatePierCastSavedReportEnvelope,
  validatePierCastSavedReportRead,
} from "./pierCastConditionsValidation";
import {
  pierCastLakeTroutV5NeedsMap,
  projectPierCastLakeTroutStandingsV5,
} from "./pierCastLakeTroutV5";
import {
  clearUnverifiedPierCastTargetSummariesV5,
  projectPierCastCityReportLabelsV5,
  projectPierCastLeaderboardV5,
  projectPierCastTargetSpeciesSummariesV5,
} from "./pierCastOpportunityV5";
import {
  addAuditedPierStructures,
  getAuditedPierTarget,
  getAuditedPierTargets,
  PIER_CAST_TARGET_AUDIT,
} from "../supabase/functions/_shared/pierCastEngine/config/pierTargetAudit";
import { adaptPierCastCityReportToAuditedTargets } from "../supabase/functions/_shared/pierCastEngine/pipeline/conditionsV4";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const CLIENT_TIMEOUT_MS = 15_000;
const TARGET_SUMMARY_MAP_CACHE_MS = 15 * 60 * 1000;
let targetSummaryMapCache: {
  value: PierCastConditionsMapResponseV4;
  cachedAt: number;
} | null = null;
let targetSummaryMapRequest: Promise<PierCastConditionsMapResponseV4> | null =
  null;

export class PierCastRequestError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly status: number,
  ) {
    super(message);
    this.name = "PierCastRequestError";
  }
}

export async function fetchPierCastConditionsCatalog(): Promise<
  PierCastConditionsCatalogResponseV4
> {
  const catalog = validatePierCastConditionsCatalog(
    await pierCastGet(`conditions/catalog?targetAudit=${PIER_CAST_TARGET_AUDIT}`, false),
  );
  return {
    ...catalog,
    cities: catalog.cities.map((city) => {
      const audited = getAuditedPierTargets(city.cityId);
      return audited
        ? {
          ...city,
          structures: addAuditedPierStructures(city.cityId, city.structures),
          supportedSpeciesIds: audited
            .filter((target) => city.supportedSpeciesIds.includes(target.speciesId))
            .map((target) => target.speciesId),
        }
        : city;
    }),
  };
}

export function fetchPierCastOwnerReviewCatalog(): Promise<
  PierCastCatalogResponse
> {
  return pierCastGet<PierCastCatalogResponse>("review/catalog", true);
}

export function fetchPierCastOwnerV3ReviewOutlook(): Promise<
  PierCastV3ReviewOutlookResponse
> {
  return pierCastGet<PierCastV3ReviewOutlookResponse>(
    "review/v3/outlook",
    true,
  );
}

async function pierCastGet<ResponseType>(
  path: string,
  requireAuth: boolean,
  timeoutMs = CLIENT_TIMEOUT_MS,
): Promise<ResponseType> {
  return pierCastRequest<ResponseType>(
    path,
    requireAuth,
    "GET",
    undefined,
    timeoutMs,
  );
}

async function pierCastRequest<ResponseType>(
  path: string,
  requireAuth: boolean,
  method: "GET" | "POST",
  body?: unknown,
  timeoutMs = CLIENT_TIMEOUT_MS,
): Promise<ResponseType> {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Missing Supabase configuration for PierCast.");
  }
  const headers: Record<string, string> = {
    Accept: "application/json",
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${supabaseAnonKey}`,
  };
  if (requireAuth) headers["x-user-token"] = await getValidAccessToken();
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let failureTracked = false;
  captureAnalytics("pier_cast_request_started", { path });
  try {
    const response = await fetch(
      `${supabaseUrl}/functions/v1/pier-cast/${path}`,
      {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      },
    );
    const text = await response.text();
    const parsed = parseJsonOrText(text);
    if (!response.ok) {
      captureAnalytics("pier_cast_request_failed", {
        path,
        status: response.status,
        duration_ms: Date.now() - startedAt,
      });
      failureTracked = true;
      throw new PierCastRequestError(
        readErrorMessage(parsed, response.status),
        readErrorCode(parsed),
        response.status,
      );
    }
    captureAnalytics("pier_cast_request_succeeded", {
      path,
      status: response.status,
      duration_ms: Date.now() - startedAt,
    });
    return parsed as ResponseType;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      captureAnalytics("pier_cast_request_failed", {
        path,
        status: 0,
        duration_ms: Date.now() - startedAt,
        reason: "timeout",
      });
      throw new Error("PierCast request timed out. Please try again.");
    }
    if (!failureTracked) {
      captureAnalytics("pier_cast_request_failed", {
        path,
        status: 0,
        duration_ms: Date.now() - startedAt,
        reason: "network",
      });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonOrText(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function readErrorCode(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== "object") return null;
  const code = (parsed as { error?: unknown }).error;
  return typeof code === "string" && code.length > 0 ? code : null;
}

function readErrorMessage(parsed: unknown, status: number): string {
  if (typeof parsed === "string" && parsed.length > 0) return parsed;
  if (parsed && typeof parsed === "object") {
    const body = parsed as { message?: unknown; error?: unknown };
    if (typeof body.message === "string" && body.message.length > 0) {
      return body.message;
    }
    if (typeof body.error === "string" && body.error.length > 0) {
      return body.error;
    }
  }
  return `PierCast request failed with status ${status}.`;
}

async function fetchPierCastTargetConditionsTransport(
  speciesId?: PierCastSpeciesId,
): Promise<PierCastLeaderboardResponseV4> {
  const query = speciesId ? `&speciesId=${encodeURIComponent(speciesId)}` : "";
  return validatePierCastConditionsLeaderboard(
    await pierCastGet(`conditions/leaderboard?targetAudit=${PIER_CAST_TARGET_AUDIT}${query}`, false),
    speciesId,
  );
}
export async function fetchPierCastConditionsMap(
  speciesId?: PierCastSpeciesId,
): Promise<PierCastConditionsMapResponseV4> {
  const query = speciesId ? `&speciesId=${encodeURIComponent(speciesId)}` : "";
  const map = validatePierCastConditionsMap(
    await pierCastGet(`conditions/map?targetAudit=${PIER_CAST_TARGET_AUDIT}${query}`, false),
    speciesId,
  );
  if (!speciesId) return map;
  return {
    ...map,
    cities: map.cities.map((city) => {
      const target = getAuditedPierTarget(city.cityId, speciesId);
      return getAuditedPierTargets(city.cityId) && (!target || target.riverName)
        ? { ...city, selectedSpecies: null }
        : city;
    }),
  };
}

/**
 * The all-species conditions map (every city's lake, coordinates and five-day
 * modeled temperature timeline), shared by target-conditions projection and the
 * PierCast landing page. Cached for 15 minutes and de-duplicated in flight.
 */
export function fetchPierCastConditionsSummaryMap(
  options?: { force?: boolean },
): Promise<PierCastConditionsMapResponseV4> {
  return fetchPierCastTargetSummaryMap(options?.force === true);
}

function fetchPierCastTargetSummaryMap(force = false): Promise<
  PierCastConditionsMapResponseV4
> {
  if (
    !force &&
    targetSummaryMapCache &&
    Date.now() - targetSummaryMapCache.cachedAt < TARGET_SUMMARY_MAP_CACHE_MS
  ) {
    return Promise.resolve(targetSummaryMapCache.value);
  }
  if (targetSummaryMapRequest) return targetSummaryMapRequest;
  targetSummaryMapRequest = fetchPierCastConditionsMap()
    .then((value) => {
      targetSummaryMapCache = { value, cachedAt: Date.now() };
      return value;
    })
    .finally(() => {
      targetSummaryMapRequest = null;
    });
  return targetSummaryMapRequest;
}

export type PierCastTargetConditionsResponse = Omit<
  PierCastLeaderboardResponseV4,
  "cities"
> & {
  cities: Array<
    Omit<PierCastLeaderboardResponseV4["cities"][number], "rank"> & {
      rank: null;
    }
  >;
};

/**
 * Loads one species' city conditions for app features such as My Piers.
 *
 * The frozen v4 transport is still named `conditions/leaderboard` for older
 * installed clients. Version 1.18 treats it only as a conditions feed and
 * clears relative city ranks before returning it to shipping UI code. Lake
 * trout keeps its approved v5 city calibration, while the map response fills
 * current temperatures for newly admitted cities when needed.
 */
export async function fetchPierCastTargetConditionsForApp(
  speciesId?: PierCastSpeciesId,
): Promise<PierCastTargetConditionsResponse> {
  const summaryMapRequest = fetchPierCastTargetSummaryMap().catch(() => null);
  const leaderboard = await fetchPierCastTargetConditionsTransport(speciesId);
  const summaryMap = await summaryMapRequest;
  const base = leaderboard.selectedSpeciesId === "lake_trout"
    ? projectPierCastLakeTroutStandingsV5({
      leaderboard,
      map: pierCastLakeTroutV5NeedsMap(leaderboard, true) ? summaryMap : null,
      auditedTargets: true,
    })
    : leaderboard;
  const projected = projectPierCastLeaderboardV5(base, true);
  const conditions = summaryMap
    ? projectPierCastTargetSpeciesSummariesV5({
      leaderboard: projected,
      map: summaryMap,
      auditedTargets: true,
    })
    : clearUnverifiedPierCastTargetSummariesV5(projected);
  return {
    ...conditions,
    cities: conditions.cities.map((city) => ({ ...city, rank: null })),
  };
}
export async function fetchPierCastObservedTemperatureMap(): Promise<
  PierCastObservedTemperatureMapResponseV1
> {
  return validatePierCastObservedTemperatureMap(
    await pierCastGet("observations/temperature-map", false),
  );
}
export async function fetchPierCastMapFoundation(): Promise<
  PierCastMapFoundationResponse
> {
  // A cold Edge isolate must synchronize four NOAA systems and five paid wind
  // batches before its first response; warm and CDN-cached reads remain fast.
  return validatePierCastMapFoundation(
    await pierCastGet("map-foundation", false, 30_000),
  );
}
export async function fetchPierCastConditionsCityReport(
  cityId: string,
  speciesId: PierCastSpeciesId,
): Promise<PierCastSavedReportEnvelopeV4> {
  return validatePierCastSavedReportEnvelope(
    await pierCastGet(
      `conditions/report?cityId=${encodeURIComponent(cityId)}&speciesId=${
        encodeURIComponent(speciesId)
      }&targetAudit=${PIER_CAST_TARGET_AUDIT}`,
      true,
    ),
    { cityId, speciesId },
  );
}

export async function fetchPierCastConditionsCityReportForApp(
  cityId: string,
  speciesId: PierCastSpeciesId,
): Promise<PierCastSavedReportEnvelopeV4> {
  const envelope = await fetchPierCastConditionsCityReport(cityId, speciesId);
  return {
    ...envelope,
    report: projectPierCastReportForApp(envelope.report, speciesId),
  };
}
export async function fetchSavedPierCastConditionsReport(
  speciesId?: PierCastSpeciesId,
): Promise<PierCastSavedReportReadV4> {
  const query = speciesId ? `&speciesId=${encodeURIComponent(speciesId)}` : "";
  const saved = validatePierCastSavedReportRead(
    await pierCastGet(`conditions/saved-report?targetAudit=${PIER_CAST_TARGET_AUDIT}${query}`, true),
  );
  if (saved.status !== "available") return saved;
  return {
    ...saved,
    envelope: {
      ...saved.envelope,
      report: projectPierCastReportForApp(saved.envelope.report, speciesId),
    },
  };
}

function projectPierCastReportForApp(
  report: PierCastCityReportReadV4,
  speciesId?: PierCastSpeciesId,
): PierCastCityReportReadV4 {
  const updated = adaptPierCastCityReportToAuditedTargets(report, speciesId);
  return projectPierCastCityReportLabelsV5(
    updated,
    updated.targetAuditVersion === PIER_CAST_TARGET_AUDIT,
  );
}
