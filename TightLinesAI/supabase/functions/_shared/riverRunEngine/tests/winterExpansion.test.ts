import { assert, assertEquals } from "jsr:@std/assert";
import {
  WINTER_PHASE_ONE,
  WINTER_PHASE_TWO,
  WINTER_RESEARCH_HOLDS,
} from "../config/winterExpansion.ts";
import {
  addDays,
  buildDailySnapshot,
  isRunSeasonallyActive,
  resolveActiveRunWindow,
  resolveRunStage,
  resolveSeasonalZone,
  RIVER_RUN_RUN_PROFILES,
  scoreFishInRiver,
  validateConfigurationRevision,
  validateRunProfile,
} from "../index.ts";
import {
  resolveRiverSpotFinderRecommendedSections,
  riverRunSpotFinderForRiver,
} from "../../../../../lib/riverRunSpotFinder.ts";

const docs = [...WINTER_PHASE_ONE, ...WINTER_PHASE_TWO];
Deno.test("Every steelhead expansion candidate has one phase-specific release decision", () => {
  assertEquals(WINTER_PHASE_ONE.length, 5);
  assertEquals(
    WINTER_PHASE_TWO.length + Object.keys(WINTER_RESEARCH_HOLDS).length,
    6,
  );
  const remaining = new Set(RIVER_RUN_RUN_PROFILES.map((r) => r.riverId));
  for (const run of RIVER_RUN_RUN_PROFILES) {
    if (run.species === "steelhead" && run.season === "winter") {
      remaining.delete(run.riverId);
    }
  }
  assertEquals(
    remaining,
    new Set([
      ...WINTER_PHASE_TWO.map((d) => d.river.riverId),
      ...Object.keys(WINTER_RESEARCH_HOLDS),
      "bois_brule",
    ]),
  );
});
for (const document of docs) {
  const river = document.river;
  const run = document.runs.at(-1)!;
  Deno.test(
    run.runId + " validates with one supported source contract",
    () => {
      assertEquals(
        validateConfigurationRevision({
          configKey: river.riverId,
          revision: 1,
          status: "draft",
          evidenceNotes: "winter review",
          document,
        }).filter((i) => i.severity === "error"),
        [],
      );
      const result = validateRunProfile(run, river);
      assert(result.valid);
      assertEquals(result.publicVisible, WINTER_PHASE_ONE.includes(document));
      assertEquals(run.push, undefined);
      assertEquals(run.conditionsSuggest, undefined);
      const reach = run.activity!.inputReach!;
      assertEquals(
        reach.waterTemperatureSourceIds.length,
        ["clackamas", "north_umpqua"].includes(run.riverId) ? 1 : 0,
      );
      assertEquals(
        reach.hydraulicSourceIds.length,
        ["salmon_ny", "oak_orchard", "lower_genesee"].includes(run.riverId)
          ? 0
          : 1,
      );
      assertEquals(reach.weatherPointIds.length, 1);
      if (!reach.waterTemperatureSourceIds.length) {
        assertEquals(run.activity!.confidenceCeiling, "Limited");
      }
    },
  );
  Deno.test(
    run.runId +
      " observes exact boundaries and presence in normal and leap years",
    () => {
      for (const year of [2027, 2028]) {
        const w = resolveActiveRunWindow(run, year + "-02-01");
        const prior = addDays(w.startDate, -1);
        for (const date of [prior, addDays(w.endDate, 1)]) {
          assert(!isRunSeasonallyActive(run, date));
          assertEquals(scoreFishInRiver(run, date).score, null);
        }
        if (run.runType === "holding") {
          const fall = document.runs.find((r) =>
            r.runId === run.riverId + "_fall_steelhead"
          )!;
          assert(
            isRunSeasonallyActive(fall, prior) &&
              !isRunSeasonallyActive(fall, w.startDate),
          );
          assertEquals(
            scoreFishInRiver(fall, prior).score,
            scoreFishInRiver(run, w.startDate).score,
          );
          assertEquals(w.endDate, year + "-02-28");
        } else {
          assert(
            scoreFishInRiver(run, w.peakDate).score! >
              scoreFishInRiver(run, w.startDate).score!,
          );
          assertEquals(
            scoreFishInRiver(run, w.peakDate).score,
            run.historicalPresence.maximum * 10,
          );
        }
        let previous = 101;
        for (
          let date = w.startDate;
          date <= w.endDate;
          date = addDays(date, 1)
        ) {
          assert(isRunSeasonallyActive(run, date), date);
          const score = scoreFishInRiver(run, date).score;
          assert(score != null && score > 0 && score <= 100);
          if (run.runType === "holding") assert(score <= previous);
          previous = score;
        }
      }
    },
  );
  Deno.test(
    run.runId + " produces winter snapshots with species-matched access",
    () => {
      const w = resolveActiveRunWindow(run, "2027-02-01");
      const finder = riverRunSpotFinderForRiver(
        run.riverId,
        run.species,
        undefined,
        run.season,
      );
      assert(finder);
      assert(
        !finder.sections.some((s) =>
          s.spots.some((spot) =>
            ["salmon_ny_upper_fly", "trail_creek_forks", "trail_creek_us35"]
              .includes(spot.id)
          )
        ),
      );
      assert(!finder.sections.some((s) => s.id === "trail_creek_upper_access"));
      for (
        const localDate of [
          w.startDate,
          w.buildingEstablishedStartDate,
          w.peakDate,
          w.endDate,
        ]
      ) {
        const snapshot = buildDailySnapshot({
          river,
          run,
          localDate,
          conditionsEvidenceByDate: {},
          engineVersion: "review",
          configVersion: document.configVersion,
        });
        const stage = resolveRunStage(run, localDate);
        assertEquals(snapshot.runStage.label, stage.label);
        assert(
          !/chinook|coho|fall spawning|brown trout/i.test(
            stage.headline + " " + stage.detail,
          ),
        );
        const zone = resolveSeasonalZone({ river, run, stage, localDate });
        const result = resolveRiverSpotFinderRecommendedSections(finder, zone);
        if (stage.stage !== "beginning" || run.runType === "holding") {
          assert(result.recommendedSections.length > 0, localDate);
        }
        if (run.runType === "holding") {
          assert(result.preferredStartSections.length > 0);
        }
      }
    },
  );
}

Deno.test("five winter seasons reconcile to unique review dates and conservative flow limits", async () => {
  for (const document of docs) {
    const run = document.runs.at(-1)!;
    const path = "../../../../../docs/audits/river-run-" +
      run.runId.replaceAll("_", "-");
    const report = JSON.parse(
      await Deno.readTextFile(
        new URL(path + "-activity-replay.json", import.meta.url),
      ),
    );
    assertEquals(report.runId, run.runId);
    assertEquals(report.rulesVersion, run.activity!.version);
    assertEquals(report.usableDays, report.expectedDays);
    assertEquals(report.reviewSampleSize, 100);
    if (WINTER_PHASE_ONE.includes(document)) {
      assertEquals(report.auditVersion, run.publicAudit.auditVersion);
      assertEquals(report.stageBlocks.length, 15);
      for (const block of ["early", "middle", "late"]) {
        const stages = report.stageBlocks.filter((r: { block: string }) =>
          r.block === block
        );
        assertEquals(
          stages.reduce(
            (n: number, r: { samples: number }) => n + r.samples,
            0,
          ),
          report.usableDays,
        );
      }
    }
    assertEquals(Object.values(report.invariants).filter(Boolean), []);
    assert(report.counterfactuals.favorable > report.counterfactuals.cold);
    assert(
      report.counterfactuals.gradualWarming > report.counterfactuals.largeSwing,
    );
    if (report.mode === "measured_water") {
      assert(report.byFlowBand.very_high.scores.max <= 69);
      assert(
        report.byFlowBand.very_high.scores.median <
          report.byFlowBand.ideal.scores.median,
      );
    }
    if (report.byFlowBand?.blown_out) {
      assert(report.byFlowBand.blown_out.scores.max <= 19);
    }
    const csv = await Deno.readTextFile(
      new URL(path + "-review-100.csv", import.meta.url),
    );
    const dates = csv.trim().split("\n").slice(1).map((row) =>
      row.split(",")[1]
    );
    assertEquals(new Set(dates).size, 100);
    for (const date of dates) {
      assert(isRunSeasonallyActive(run, date), run.runId + " " + date);
    }
  }
});
