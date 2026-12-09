import {
  PIER_CAST_PUBLIC_RELEASE,
  PIER_CAST_RESEARCH_DISCLOSURE,
} from "../_shared/pierCastEngine/config/publicRelease.ts";
import { selectPierCastDailyHeadline } from "../_shared/pierCastEngine/scoring/headline.ts";
import {
  PIER_CAST_SAVED_REPORT_ENVELOPE_VERSION,
  type PierCastConditionsOutlookV4,
  type PierCastSavedReportEnvelopeV4,
} from "../../../lib/pierCastConditionsV4.ts";
import {
  adaptPierCastCityReportToAuditedTargets,
  buildPierCastConditionsV4Outlook,
  type PierCastConditionsV4SourceOutlook,
  projectPierCastConditionsCityReportV4,
} from "../_shared/pierCastEngine/pipeline/conditionsV4.ts";
import type {
  PierCastCityId,
  PierCastReviewDateOutlook,
  PierCastReviewOutlookResponse,
  PierCastSpeciesId,
} from "../_shared/pierCastEngine/types.ts";

const PRIMARY_SPECIES_IDS = new Set([
  "atlantic_salmon",
  "coho_salmon",
  "chinook_salmon",
  "steelhead",
  "brown_trout",
  "lake_trout",
  "freshwater_drum",
]);

function primaryHeadline(date: PierCastReviewDateOutlook) {
  if (date.headline.overall.status !== "available") return date.headline;
  return selectPierCastDailyHeadline(
    date.species.filter((species) => PRIMARY_SPECIES_IDS.has(species.speciesId))
      .map((species) => ({
        speciesId: species.speciesId,
        biological: species.biological,
        coverage: species.coverage,
        targetingEligibility: species.targetingEligibility,
        promotion: species.promotion,
      })),
  );
}

export class PierCastAccessError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

/** Public map projection: modeled temperature only, never scores or species. */
export function temperatureMapOnly(outlook: PierCastReviewOutlookResponse) {
  const cities = outlook.cities.map((city) => ({
    cityId: city.cityId,
    points: (city.temperatureTimeline ?? []).map((point) => ({
      validAt: point.validAt,
      temperatureC: point.temperatureC,
    })),
  }));
  const expectedPointCount = cities[0]?.points.length ?? 0;
  const expectedTimes = cities[0]?.points.map((point) => point.validAt) ?? [];
  const timelineIsOrdered = expectedTimes.every((validAt, index) => {
    const parsed = Date.parse(validAt);
    return Number.isFinite(parsed) &&
      (index === 0 || parsed > Date.parse(expectedTimes[index - 1]!));
  });
  if (
    cities.length === 0 ||
    expectedPointCount === 0 ||
    !timelineIsOrdered ||
    cities.some((city) =>
      city.points.length !== expectedPointCount ||
      city.points.some((point, index) =>
        point.validAt !== expectedTimes[index] ||
        !Number.isFinite(point.temperatureC)
      )
    )
  ) {
    throw new Error("A complete coherent temperature map cycle is required.");
  }
  return {
    mode: "nearshore_temperature_map" as const,
    generatedAt: outlook.generatedAt,
    disclosure:
      "Modeled NOAA LMHOFS surface guidance at audited nearshore cells. It is not a pier thermometer and may not resolve harbor mixing, depth, river plumes, waves, or ice.",
    source: {
      productId: outlook.source.productId,
      issuedAt: outlook.source.issuedAt,
      fetchedAt: outlook.source.fetchedAt,
      cycleAgeHours: outlook.source.cycleAgeHours,
    },
    cities,
  };
}
export function leaderboardOnly(
  outlook:
    & Pick<
      PierCastReviewOutlookResponse,
      "generatedAt" | "dailyScoreSnapshot"
    >
    & {
      cities: Array<
        Pick<
          PierCastReviewOutlookResponse["cities"][number],
          "cityId" | "dates"
        >
      >;
    },
  options?: { maxCities?: number; releasePolicyVersion?: string },
) {
  const cities = outlook.cities.map((city) => ({
    cityId: city.cityId,
    dates: city.dates.slice(0, 1).map((date) => ({
      localDate: date.localDate,
      headline: primaryHeadline(date),
    })),
  })).sort((a, b) =>
    (b.dates[0]?.headline.overall.score ?? -1) -
      (a.dates[0]?.headline.overall.score ?? -1) ||
    a.cityId.localeCompare(b.cityId)
  ).slice(0, options?.maxCities ?? 5);
  const snapshot = outlook.dailyScoreSnapshot;
  return {
    generatedAt: outlook.generatedAt,
    disclosure: PIER_CAST_RESEARCH_DISCLOSURE,
    releasePolicyVersion: options?.releasePolicyVersion ??
      PIER_CAST_PUBLIC_RELEASE.version,
    ...(snapshot
      ? {
        dailyScoreSnapshot: {
          status: snapshot.status,
          lakeDate: snapshot.lakeDate,
          setAt: snapshot.setAt,
          publishAt: snapshot.publishAt,
        },
      }
      : {}),
    cities,
  };
}
export function cityReportOnly(
  outlook: PierCastReviewOutlookResponse,
  cityId: string,
): PierCastReviewOutlookResponse {
  const city = outlook.cities.find((c) => c.cityId === cityId);
  if (!city) {
    throw new PierCastAccessError(
      "city_unavailable",
      "This city is not available.",
      404,
    );
  }
  const { additionalSpeciesResearch: _research, ...report } = city;
  return {
    ...outlook,
    cities: [{
      ...report,
      dates: report.dates.map((date) => ({
        ...date,
        headline: primaryHeadline(date),
      })),
    }],
    ...(outlook.dailyScoreSnapshot
      ? {
        dailyScoreSnapshot: {
          ...outlook.dailyScoreSnapshot,
          cities: outlook.dailyScoreSnapshot.cities.filter((c) =>
            c.cityId === cityId
          ).map((city) => ({
            ...city,
            date: {
              ...city.date,
              headline: primaryHeadline(city.date),
            },
          })),
        },
      }
      : {}),
  };
}

export function createPierReportAccess(deps: {
  readOutlook: () => Promise<PierCastReviewOutlookResponse | null>;
  readClaimKeys: (userId: string) => Promise<string[]>;
  cityTimezone: (cityId: string) => string | null;
  claim: (
    userId: string,
    key: string,
    report: PierCastReviewOutlookResponse,
  ) => Promise<unknown>;
  now?: () => Date;
}) {
  return async (userId: string, free: boolean, cityId: string) => {
    const claimKeys = free ? await deps.readClaimKeys(userId) : [];
    const timezone = deps.cityTimezone(cityId);
    if (!timezone) {
      throw new PierCastAccessError(
        "city_unavailable",
        "This city is not publicly available yet.",
        404,
      );
    }
    const localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(deps.now?.() ?? new Date());
    const key = `${cityId}:${localDate}`;
    if (claimKeys.length >= 4 && !claimKeys.includes(key)) {
      throw new PierCastAccessError(
        "subscription_required",
        "Your four free PierCast reports have been used. Upgrade for another report.",
        403,
      );
    }
    const outlook = await deps.readOutlook();
    if (
      !outlook ||
      (outlook.formulaVersion !==
          "piercast-opportunity-modes-bounded-temperature-v3" &&
        !outlook.dailyScoreSnapshot)
    ) {
      throw new PierCastAccessError(
        "report_unavailable",
        "Today's report is not ready yet.",
        503,
      );
    }
    const report = cityReportOnly(outlook, cityId);
    if (report.cities[0]?.dates[0]?.localDate !== localDate) {
      throw new PierCastAccessError(
        "report_unavailable",
        "Today's report is not ready yet.",
        503,
      );
    }
    return free ? await deps.claim(userId, key, report) : report;
  };
}

export function createPierConditionsReportAccess(deps: {
  readOutlook: (auditedTargets: boolean) => Promise<PierCastConditionsOutlookV4 | null>;
  readClaimKeys: (userId: string) => Promise<string[]>;
  cityTimezone: (cityId: string) => string | null;
  claim: (
    userId: string,
    key: string,
    envelope: PierCastSavedReportEnvelopeV4,
    preserveSavedReport?: boolean,
  ) => Promise<unknown>;
  now?: () => Date;
}) {
  return async (
    userId: string,
    free: boolean,
    cityId: string,
    selectedSpeciesId: PierCastSpeciesId,
    auditedTargets = false,
  ) => {
    const claimKeys = free ? await deps.readClaimKeys(userId) : [];
    const timezone = deps.cityTimezone(cityId);
    if (!timezone) {
      throw new PierCastAccessError(
        "city_unavailable",
        "This city is not publicly available yet.",
        404,
      );
    }
    const localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(deps.now?.() ?? new Date());
    const key = `${cityId}:${localDate}`;
    if (claimKeys.length >= 4 && !claimKeys.includes(key)) {
      throw new PierCastAccessError(
        "subscription_required",
        "Your four free PierCast reports have been used. Upgrade for another report.",
        403,
      );
    }
    const outlook = await deps.readOutlook(auditedTargets);
    if (!outlook) {
      throw new PierCastAccessError(
        "report_unavailable",
        "Today's report is not ready yet.",
        503,
      );
    }
    let report;
    try {
      report = projectPierCastConditionsCityReportV4(
        outlook,
        cityId,
        selectedSpeciesId,
      );
    } catch (caught) {
      const speciesUnavailable = caught instanceof RangeError &&
        !caught.message.startsWith("Unknown PierCast city:");
      throw new PierCastAccessError(
        speciesUnavailable ? "species_unavailable" : "city_unavailable",
        speciesUnavailable
          ? "This species is not available for the selected city."
          : "This city is not available.",
        404,
      );
    }
    const selected = report.species.find((species) =>
      species.speciesId === selectedSpeciesId
    );
    if (selected?.seasonalOutlook.localDate !== localDate) {
      throw new PierCastAccessError(
        "report_unavailable",
        "Today's report is not ready yet.",
        503,
      );
    }
    const envelope: PierCastSavedReportEnvelopeV4 = {
      envelopeVersion: PIER_CAST_SAVED_REPORT_ENVELOPE_VERSION,
      reportKey: key,
      generatedAt: outlook.generatedAt,
      report,
      migration: { source: "native_v4", legacyFormulaVersion: null },
    };
    if (!free) return envelope;
    if (!report.targetAuditVersion) return await deps.claim(userId, key, envelope);

    // Both builds share the existing city/day entitlement and saved report.
    // Persist the compatibility projection from the same NOAA cycle.
    const commonOutlook = buildPierCastConditionsV4Outlook({
      generatedAt: outlook.generatedAt,
      source: outlook.source,
      cities: outlook.cities.map(({ cityId, species, temperatureTimeline }) => ({
        cityId: cityId as PierCastCityId,
        temperatureTimeline,
        dates: species.slice(0, 1).map(({ seasonalOutlook }) => ({
          localDate: seasonalOutlook.localDate,
        })),
      })),
    });
    const commonReport = projectSavedCityReport(commonOutlook, cityId, selectedSpeciesId);
    await deps.claim(userId, key, {
      ...envelope,
      report: { ...commonReport, disclosure: report.disclosure },
    }, true);
    return envelope;
  };
}

export type PierCastSavedReportReadV4 =
  | { status: "available"; envelope: PierCastSavedReportEnvelopeV4 }
  | {
    status: "archived_legacy";
    envelope: null;
    reason: string;
    refreshAvailable: true;
  }
  | { status: "empty"; envelope: null };

export function readPierCastSavedReportV4(
  value: unknown,
  selectedSpeciesId: PierCastSpeciesId | null,
  auditedTargets = false,
): PierCastSavedReportReadV4 {
  if (value === null || value === undefined) {
    return { status: "empty", envelope: null };
  }
  if (isNativeSavedReportV4(value)) {
    const report = auditedTargets
      ? adaptPierCastCityReportToAuditedTargets(
        value.report,
        selectedSpeciesId ?? value.report.selectedSpeciesId,
      )
      : value.report;
    return { status: "available", envelope: { ...value, report } };
  }
  if (!selectedSpeciesId || !isAdaptableLegacyReport(value)) {
    return {
      status: "archived_legacy",
      envelope: null,
      reason:
        "This saved report uses the retired score format and cannot be translated without inventing conditions. Refresh the city to create a current report.",
      refreshAvailable: true,
    };
  }
  try {
    const outlook = buildPierCastConditionsV4Outlook(value, auditedTargets);
    const legacyFormulaVersion = typeof (value as Record<string, unknown>)
        .formulaVersion === "string"
      ? (value as Record<string, unknown>).formulaVersion as string
      : null;
    const cityId = value.cities[0]!.cityId;
    const report = auditedTargets
      ? projectSavedCityReport(outlook, cityId, selectedSpeciesId)
      : projectPierCastConditionsCityReportV4(outlook, cityId, selectedSpeciesId);
    const selected = report.species.find((species) =>
      species.speciesId === report.selectedSpeciesId
    );
    if (
      !selected || selected.seasonalOutlook.status !== "available" ||
      selected.thermalMatch.status !== "available"
    ) {
      throw new Error("Legacy conditions are incomplete.");
    }
    return {
      status: "available",
      envelope: {
        envelopeVersion: PIER_CAST_SAVED_REPORT_ENVELOPE_VERSION,
        reportKey: `${cityId}:${selected.seasonalOutlook.localDate}`,
        generatedAt: outlook.generatedAt,
        report,
        migration: { source: "adapted_legacy", legacyFormulaVersion },
      },
    };
  } catch {
    return {
      status: "archived_legacy",
      envelope: null,
      reason:
        "This saved report does not contain enough source data for the new seasonal and temperature labels. Refresh the city to create a current report.",
      refreshAvailable: true,
    };
  }
}

function projectSavedCityReport(
  outlook: PierCastConditionsOutlookV4,
  cityId: string,
  requested: PierCastSpeciesId,
) {
  const species = outlook.cities.find((city) => city.cityId === cityId)?.species ?? [];
  const selected = species.find((row) => row.speciesId === requested) ?? species[0];
  return projectPierCastConditionsCityReportV4(
    outlook,
    cityId,
    selected?.speciesId ?? requested,
  );
}

function isNativeSavedReportV4(
  value: unknown,
): value is PierCastSavedReportEnvelopeV4 {
  if (!isRecord(value)) return false;
  return value.envelopeVersion === PIER_CAST_SAVED_REPORT_ENVELOPE_VERSION &&
    typeof value.reportKey === "string" &&
    typeof value.generatedAt === "string" &&
    Number.isFinite(Date.parse(value.generatedAt)) &&
    isRecord(value.report) &&
    value.report.schemaVersion === "piercast-conditions-v4" &&
    value.report.formulaVersion === "seasonal-outlook-plus-thermal-match-v1" &&
    typeof value.report.cityId === "string" &&
    typeof value.report.selectedSpeciesId === "string" &&
    Array.isArray(value.report.species) &&
    Array.isArray(value.report.temperatureTimeline);
}

function isAdaptableLegacyReport(
  value: unknown,
): value is PierCastConditionsV4SourceOutlook {
  if (
    !isRecord(value) || typeof value.generatedAt !== "string" ||
    !Number.isFinite(Date.parse(value.generatedAt)) ||
    !isRecord(value.source) ||
    value.source.status !== "fresh_archived_complete_cycle" ||
    value.source.productId !== "NOAA_NOS_LMHOFS_REGULARGRID" ||
    typeof value.source.issuedAt !== "string" ||
    !Number.isFinite(Date.parse(value.source.issuedAt)) ||
    typeof value.source.fetchedAt !== "string" ||
    !Number.isFinite(Date.parse(value.source.fetchedAt)) ||
    !Number.isFinite(value.source.cycleAgeHours) ||
    !Array.isArray(value.cities) || value.cities.length !== 1
  ) return false;
  const city = value.cities[0];
  return isRecord(city) && typeof city.cityId === "string" &&
    Array.isArray(city.temperatureTimeline) &&
    city.temperatureTimeline.length > 0 &&
    city.temperatureTimeline.every((point) =>
      isRecord(point) &&
      typeof point.validAt === "string" &&
      Number.isFinite(Date.parse(point.validAt)) &&
      Number.isFinite(point.temperatureC)
    ) &&
    Array.isArray(city.dates) && isRecord(city.dates[0]) &&
    typeof city.dates[0].localDate === "string";
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}
