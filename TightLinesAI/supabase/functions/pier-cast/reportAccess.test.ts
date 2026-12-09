import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert";
import type { PierCastSavedReportEnvelopeV4 } from "../../../lib/pierCastConditionsV4.ts";
import {
  cityReportOnly,
  createPierConditionsReportAccess,
  createPierReportAccess,
  leaderboardOnly,
  PierCastAccessError,
  readPierCastSavedReportV4,
  temperatureMapOnly,
} from "./reportAccess.ts";
import type { PierCastReviewOutlookResponse } from "../_shared/pierCastEngine/index.ts";
import { buildPierCastConditionsV4Outlook } from "../_shared/pierCastEngine/pipeline/conditionsV4.ts";

function fixture() {
  const date = {
    localDate: "2026-09-13",
    timezone: "America/Detroit",
    scope: "remaining_day",
    requestedInterval: { start: "a", end: "b" },
    openWaterNoticeApplies: false,
    headline: { overall: { status: "available", score: 7, displayScore: 7 } },
    species: [{ secret: "full species report" }],
    waterTemperature: { points: [{ secret: "temperature" }] },
  };
  return {
    mode: "review",
    previewOnly: true,
    generatedAt: "2026-09-13T15:00:00Z",
    ratingName: "FinFindr Opportunity Rating",
    ratingDisplayFormat: "X.X/10",
    disclosure: "test",
    formulaVersion: "seasonal-opportunity-bounded-temperature-v2",
    source: {},
    dailyScoreSnapshot: {
      cities: [{ cityId: "ludington_mi", date }, {
        cityId: "grand_haven_mi",
        date,
      }],
    },
    cities: ["ludington_mi", "grand_haven_mi"].map((cityId) => ({
      cityId,
      displayName: cityId,
      timezone: "America/Detroit",
      representationDecision: "blocked_insufficient_evidence",
      dates: [date],
      temperatureTimeline: [{ secret: "timeline" }],
      temperatureEvents: { events: [{ secret: "thermal event" }] },
      additionalSpeciesResearch: [{ secret: "research" }],
    })),
  } as unknown as PierCastReviewOutlookResponse;
}
Deno.test("leaderboard and city projections cannot leak another city's report", () => {
  const outlook = fixture();
  const leaderboard = leaderboardOnly(outlook);
  assertEquals(leaderboard.cities.length, 2);
  assertEquals(JSON.stringify(leaderboard).includes("secret"), false);
  assertEquals("cities" in (leaderboard.dailyScoreSnapshot ?? {}), false);
  const report = cityReportOnly(outlook, "ludington_mi");
  assertEquals(report.cities.length, 1);
  assertEquals(report.dailyScoreSnapshot?.cities.map((c) => c.cityId), [
    "ludington_mi",
  ]);
  assertEquals(report.cities[0].additionalSpeciesResearch, undefined);
  assertEquals(report.cities[0].temperatureEvents?.events.length, 1);
});
Deno.test("temperature map exposes only coherent modeled timelines and provenance", () => {
  const outlook = fixture();
  outlook.source = {
    status: "fresh_archived_complete_cycle",
    productId: "NOAA_NOS_LMHOFS_REGULARGRID",
    issuedAt: "2026-09-25T06:00:00Z",
    fetchedAt: "2026-09-25T08:00:00Z",
    cycleAgeHours: 6,
    cityCount: 2,
    sampleCount: 4,
  };
  outlook.cities.forEach((city, cityIndex) => {
    city.temperatureTimeline = [
      { validAt: "2026-09-25T12:00:00Z", temperatureC: 12 + cityIndex },
      { validAt: "2026-09-25T13:00:00Z", temperatureC: 13 + cityIndex },
    ];
  });
  const projected = temperatureMapOnly(outlook);
  assertEquals(projected.mode, "nearshore_temperature_map");
  assertEquals(projected.source.productId, "NOAA_NOS_LMHOFS_REGULARGRID");
  assertEquals(projected.cities.length, 2);
  assertEquals(
    projected.cities.every((city) => city.points.length === 2),
    true,
  );
  assertEquals(JSON.stringify(projected).includes("secret"), false);

  outlook.cities[1].temperatureTimeline?.pop();
  assertThrows(() => temperatureMapOnly(outlook), Error, "complete coherent");
});
Deno.test("four lifetime city/day reports, refreshing conditions, upgrade, user isolation, no failed claim", async () => {
  const claims = new Map<string, string[]>();
  let now = new Date("2026-09-13T15:00:00Z");
  let outlook: PierCastReviewOutlookResponse | null = fixture();
  let commits = 0;
  const read = createPierReportAccess({
    readOutlook: async () => outlook,
    readClaimKeys: async (user) => claims.get(user) ?? [],
    cityTimezone: (city) =>
      ["ludington_mi", "grand_haven_mi"].includes(city)
        ? "America/Detroit"
        : null,
    now: () => now,
    claim: async (user, key, report) => {
      commits++;
      claims.set(user, [...new Set([...(claims.get(user) ?? []), key])]);
      return report;
    },
  });
  await read("a", true, "ludington_mi");
  outlook!.generatedAt = "2026-09-13T16:00:00Z";
  assertEquals(
    (await read("a", true, "ludington_mi") as PierCastReviewOutlookResponse)
      .generatedAt,
    outlook!.generatedAt,
  );
  await read("a", true, "grand_haven_mi");
  await read("b", true, "grand_haven_mi");
  await read("a", false, "grand_haven_mi");
  assertEquals(commits, 4);
  now = new Date("2026-09-14T15:00:00Z");
  await assertRejects(
    () => read("c", true, "ludington_mi"),
    PierCastAccessError,
    "not ready",
  );
  outlook = null;
  await assertRejects(
    () => read("c", true, "ludington_mi"),
    PierCastAccessError,
    "not ready",
  );
  assertEquals(claims.has("c"), false);
  assertEquals(commits, 4);
});

Deno.test("v4 reports use the existing city/day entitlement and store a versioned envelope", async () => {
  const legacySource = {
    generatedAt: "2026-09-20T15:00:00Z",
    source: {
      status: "fresh_archived_complete_cycle" as const,
      productId: "NOAA_NOS_LMHOFS_REGULARGRID" as const,
      issuedAt: "2026-09-20T12:00:00Z",
      fetchedAt: "2026-09-20T12:10:00Z",
      cycleAgeHours: 3,
      cityCount: 1,
      sampleCount: 2,
    },
    cities: [{
      cityId: "grand_haven_mi" as const,
      dates: [{ localDate: "2026-09-20" }],
      temperatureTimeline: [
        { validAt: "2026-09-20T15:00:00Z", temperatureC: 12 },
        { validAt: "2026-09-20T16:00:00Z", temperatureC: 12.2 },
      ],
    }],
  };
  const outlook = buildPierCastConditionsV4Outlook(legacySource);
  const claims = new Map<string, string[]>();
  const committed: unknown[] = [];
  const read = createPierConditionsReportAccess({
    readOutlook: () => Promise.resolve(outlook),
    readClaimKeys: (userId) => Promise.resolve(claims.get(userId) ?? []),
    cityTimezone: (cityId) =>
      cityId === "grand_haven_mi" ? "America/Detroit" : null,
    now: () => new Date("2026-09-20T15:30:00Z"),
    claim: (userId, key, envelope) => {
      claims.set(userId, [...new Set([...(claims.get(userId) ?? []), key])]);
      committed.push(envelope);
      return Promise.resolve(envelope);
    },
  });
  const first = await read(
    "user-a",
    true,
    "grand_haven_mi",
    "chinook_salmon",
  ) as {
    envelopeVersion: string;
    reportKey: string;
    report: { species: unknown[] };
  };
  assertEquals(first.envelopeVersion, "piercast-saved-report-v4");
  assertEquals(first.reportKey, "grand_haven_mi:2026-09-20");
  assertEquals(first.report.species.length, 14);
  await read("user-a", true, "grand_haven_mi", "coho_salmon");
  await assertRejects(
    () => read("user-a", true, "grand_haven_mi", "atlantic_salmon"),
    PierCastAccessError,
    "species",
  );
  assertEquals(claims.get("user-a"), ["grand_haven_mi:2026-09-20"]);
  assertEquals(committed.length, 2);
});

Deno.test("saved v4 reads never fabricate conditions from incomplete legacy reports", () => {
  const archived = readPierCastSavedReportV4(
    { formulaVersion: "seasonal-opportunity-bounded-temperature-v2" },
    "chinook_salmon",
  );
  assertEquals(archived.status, "archived_legacy");
  if (archived.status === "archived_legacy") {
    assertEquals(archived.refreshAvailable, true);
  }
  assertEquals(readPierCastSavedReportV4(null, null), {
    status: "empty",
    envelope: null,
  });
});

Deno.test("future audited claims preserve the App Store saved report and reuse the same entitlement", async () => {
  const generatedAt = "2026-12-09T18:00:00.000Z";
  const source = {
    generatedAt,
    source: {
      status: "fresh_archived_complete_cycle" as const,
      productId: "NOAA_NOS_LMHOFS_REGULARGRID" as const,
      issuedAt: "2026-12-09T12:00:00.000Z",
      fetchedAt: "2026-12-09T13:00:00.000Z",
      cycleAgeHours: 6,
    },
    cities: [{
      cityId: "caseville_mi" as const,
      dates: [{ localDate: "2026-12-09" }],
      temperatureTimeline: [{ validAt: generatedAt, temperatureC: 2 }],
    }],
  };
  const saved = new Map<string, PierCastSavedReportEnvelopeV4>();
  const attemptedWrites: PierCastSavedReportEnvelopeV4[] = [];
  const read = createPierConditionsReportAccess({
    readOutlook: (audited) => Promise.resolve(buildPierCastConditionsV4Outlook(source, audited)),
    readClaimKeys: (userId) => Promise.resolve(
      [...saved.keys()].filter((key) => key.startsWith(`${userId}/`))
        .map((key) => key.split("/")[1]!),
    ),
    cityTimezone: () => "America/Detroit",
    now: () => new Date(generatedAt),
    claim: (userId, key, envelope, preserve) => {
      attemptedWrites.push(envelope);
      const id = `${userId}/${key}`;
      if (!preserve || !saved.has(id)) saved.set(id, envelope);
      return Promise.resolve(saved.get(id));
    },
  });
  const existing = await read("two-builds", true, "caseville_mi", "steelhead");
  const audited = await read(
    "two-builds", true, "caseville_mi", "burbot", true,
  ) as PierCastSavedReportEnvelopeV4;
  const firstAudited = await read(
    "future-first", true, "caseville_mi", "burbot", true,
  ) as PierCastSavedReportEnvelopeV4;
  assertEquals(saved.size, 2);
  assertEquals(audited.report.selectedSpeciesId, "burbot");
  assert(audited.report.targetAuditVersion);
  assertEquals(audited.reportKey, firstAudited.reportKey);
  assertEquals(attemptedWrites.slice(1).map(({ report }) => ({
    version: report.targetAuditVersion,
    includesBurbot: report.species.some((species) => species.speciesId === "burbot"),
  })), [
    { version: undefined, includesBurbot: false },
    { version: undefined, includesBurbot: false },
  ]);

  const stored = saved.get(`two-builds/${audited.reportKey}`)!;
  assertEquals(stored, existing);
  assertEquals(readPierCastSavedReportV4(stored, "steelhead"), {
    status: "available",
    envelope: existing,
  });
  const recovered = readPierCastSavedReportV4(stored, "burbot", true);
  assertEquals(recovered, { status: "available", envelope: audited });
  const legacyFirst = readPierCastSavedReportV4(
    saved.get(`future-first/${audited.reportKey}`), null,
  );
  assert(legacyFirst.status === "available");
  assertEquals(legacyFirst.envelope.report.targetAuditVersion, undefined);
});

Deno.test("fifth distinct city/date is blocked; one of four saved reports can refresh", async () => {
  const claims = new Map<string, string[]>([["a", [
    "ludington_mi:2026-09-10", "ludington_mi:2026-09-11",
    "ludington_mi:2026-09-12", "ludington_mi:2026-09-13",
  ]]]);
  let commits = 0;
  const read = createPierReportAccess({
    readOutlook: async () => fixture(),
    readClaimKeys: async user => claims.get(user) ?? [],
    cityTimezone: () => "America/Detroit",
    now: () => new Date("2026-09-13T15:00:00Z"),
    claim: async (_user, _key, report) => { commits++; return report; },
  });
  await read("a", true, "ludington_mi");
  await assertRejects(() => read("a", true, "grand_haven_mi"), PierCastAccessError, "Upgrade");
  assertEquals(commits, 1);
});

Deno.test("public research authorization is exact-roster and does not claim scientific validation", async () => {
  const { isPierCastResearchRoster, isPierCastResearchCity, publicResearchSpecies, PIER_CAST_RESEARCH_DISCLOSURE } = await import("../_shared/pierCastEngine/config/publicRelease.ts");
  const { PIER_CAST_CITY_PROFILES } = await import("../_shared/pierCastEngine/config/cities.ts");
  const { buildPierCastCatalog } = await import("../_shared/pierCastEngine/config/catalog.ts");
  assertEquals(PIER_CAST_CITY_PROFILES.every(c => !c.publicEnabled), true);
  assertEquals(isPierCastResearchCity("unapproved_city"), false);
  assertEquals(isPierCastResearchRoster("ludington_mi", publicResearchSpecies("ludington_mi")), true);
  assertEquals(isPierCastResearchRoster("ludington_mi", [...publicResearchSpecies("ludington_mi"), "walleye"]), false);
  assertEquals(isPierCastResearchRoster("manistee_mi", publicResearchSpecies("ludington_mi")), false);
  const catalog = buildPierCastCatalog("public");
  assertEquals(catalog.disclosure, PIER_CAST_RESEARCH_DISCLOSURE);
  assertEquals(catalog.cities.map(c => c.species.length), [6,6,8,4,4,0,0,0,0,0,0,0]);
  assertEquals(catalog.cities.filter(c => c.releaseStatus === "public_research").length, 5);
  assertEquals(catalog.cities.filter(c => c.releaseStatus === "research_only").length, 7);
  const v3Catalog = buildPierCastCatalog("public", "v3");
  assertEquals(v3Catalog.cities.length, 32);
  assertEquals(v3Catalog.cities.every(c => c.releaseStatus === "public_research"), true);
  assertEquals(v3Catalog.cities.every(c => c.species.length > 0), true);
  assertEquals(v3Catalog.formulaVersion, "piercast-opportunity-modes-bounded-temperature-v3");
  assertEquals(catalog.cities.every(c => c.waterTemperatureSource?.calibrationStatus === "provisional"), true);
});

Deno.test("research launch preserves known earlier daily snapshots without accepting arbitrary partial rosters", async () => {
  const { isPierCastResearchRoster, publicResearchSpecies } = await import("../_shared/pierCastEngine/config/publicRelease.ts");
  const core = ["chinook_salmon", "coho_salmon", "steelhead", "brown_trout"];
  assertEquals(isPierCastResearchRoster("ludington_mi", core), false);
  assertEquals(isPierCastResearchRoster("ludington_mi", core, "piercast-five-city-four-species-v1"), true);
  assertEquals(isPierCastResearchRoster("ludington_mi", core, "unknown"), false);
  assertEquals(isPierCastResearchRoster("ludington_mi", ["walleye", ...core], "piercast-five-city-four-species-v1"), false);
  assertEquals(isPierCastResearchRoster("manistee_mi", publicResearchSpecies("manistee_mi").filter(id => id !== "smallmouth_bass"), "piercast-private-roster-v2-2026-09-12"), true);
});
