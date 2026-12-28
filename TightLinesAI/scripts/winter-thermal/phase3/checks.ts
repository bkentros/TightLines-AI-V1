import { strict as assert } from "node:assert";
import { runDailyPicksSurface as gear } from "../../../supabase/functions/_shared/recommenderEngine/dailyPicks/runDailyPicksSurface.ts";
import {
  runHowFishingReport as report,
  runHowFishingScoreOnly as fast,
} from "../../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
import {
  buildSharedNormalizedOutput as normalize,
  freshwaterWeatherRegime as weather,
  outlook,
} from "../../../supabase/functions/_shared/howFishingEngine/winter/model.ts";
import { buildSharedNormalizedOutput as original } from "../../../supabase/functions/_shared/howFishingEngine/normalize/buildNormalized.ts";
import { freshwaterWeatherRegime as live } from "../../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";
import { remainingFreshwaterWindows } from "../../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWindows.ts";
import { bandFromScore } from "../../../supabase/functions/_shared/howFishingEngine/score/scoreDay.ts";
import { CANONICAL_REGION_KEYS } from "../../../supabase/functions/_shared/howFishingEngine/contracts/region.ts";
import { ENGINE_CONTEXTS } from "../../../supabase/functions/_shared/howFishingEngine/contracts/context.ts";
import {
  anchors,
  priorDays,
} from "../../../supabase/functions/_shared/howFishingEngine/winter/history.ts";
import {
  evidence,
  type Packet,
} from "../../../supabase/functions/_shared/howFishingEngine/winter/water.ts";

import { packet, sample, withWater } from "../phase2/controls.ts";
Deno.test("source checks reject unrelated water, stale, future, low quality and invalid evidence", () => {
  const clean = sample();
  for (
    const mutate of [
      (p: Packet) => p.targetId = "another reach",
      (p: Packet) => p.binding.station = "unknown",
      (p: Packet) => p.binding.latitude = 42.5,
      (p: Packet) => p.binding.kind = "freshwater_lake_pond",
      (p: Packet) => p.binding.provider = "NOAA_NDBC",
      (p: Packet) => p.readings[0].quality = "provisional",
      (p: Packet) => p.readings[0].observedAt = "2025-01-16T10:00:00Z",
      (p: Packet) => p.readings[0].observedAt = "2025-01-16T17:01:00Z",
      (p: Packet) => p.asOf = "2025-01-17T17:00:00Z",
      (p: Packet) => p.readings[0].observedAt = "bad",
      (p: Packet) => p.readings = [],
    ]
  ) {
    const p = packet();
    mutate(p);
    const req = withWater(p);
    assert.equal(evidence(req), null);
    assert.equal(fast(req), fast(clean));
  }
  const req = sample();
  req.environment.measured_water_temp_f = 72;
  req.environment.measured_water_temp_source = "noaa_coops";
  assert.equal(fast(req), fast(clean));
  assert.equal(
    report(req).condition_context?.environment_snapshot.measured_water_temp_f,
    null,
  );
});
Deno.test("bad temperatures cannot lift the score and do not discard valid flow", () => {
  for (const temp of [NaN, 31, 88, Infinity]) {
    const e = evidence(withWater(packet(temp)));
    assert.equal(e?.water, null);
    assert(e?.stable);
  }
  const p = packet();
  p.readings.push({ ...p.readings[0], tempF: 52 });
  assert.equal(evidence(withWater(p))?.water, null);
  const bad = packet();
  bad.readings.push({
    ...bad.readings[0],
    observedAt: "2025-01-16T15:00:00Z",
    tempF: 32,
  });
  assert.equal(evidence(withWater(bad))?.water, null);
});
Deno.test("direct readings affect lake and river separately and never spill over to tomorrow", () => {
  for (const river of [true, false]) {
    const results = [33, 46].map((temp) => {
      const p = packet(temp);
      const req = sample(river);
      if (!river) {
        // Synthetic reviewed lake binding. A river station cannot stand in for a lake.
        p.targetId = "test-lake";
        Object.assign(p.binding, {
          waterId: p.targetId,
          provider: "NOAA_NDBC",
          kind: req.context,
          station: "test-buoy",
        });
        for (const r of p.readings) {
          Object.assign(r, {
            provider: p.binding.provider,
            station: p.binding.station,
          });
        }
      }
      withWater(p, req);
      assert.equal(!!evidence(req)?.flow, river);
      const r = report(req);
      assert.equal(r.score, fast(req));
      assert.equal(
        r.condition_context?.environment_snapshot.measured_water_temp_f,
        temp,
      );
      assert(r.summary_line.includes(temp.toFixed(1)));
      assert.equal(evidence({ ...req, local_date: "2025-01-17" }), null);
      return r.score;
    });
    assert(results[1] > results[0]);
    assert(results[0] < 65);
  }
});
Deno.test("flow and thaw signals can veto an otherwise favorable river window", () => {
  const good = withWater(packet(), sample(true, 44, 44));
  const rise = packet();
  rise.readings[1].flowCfs = 1600;
  const bad = withWater(rise, sample(true, 44, 44));
  assert(fast(good) > fast(bad));
  assert(fast(bad) <= 64);
  assert(report(bad).summary_line.includes("rising"));
  assert(fast(withWater(packet(45, 9000))) < 65);
  const coldFront = packet(42);
  coldFront.readings[1].tempF = 50;
  assert(fast(withWater(coldFront)) < 65);
  const thaw = sample(true, 44, 26);
  thaw.environment.precip_24h_in = .85;
  assert(outlook(thaw)!.melt > .9);
  assert(fast(thaw) <= 64);
  assert.equal(outlook({ ...thaw, context: "freshwater_lake_pond" })?.melt, 0);
});
Deno.test("daylight windows exclude thunder, adjacent hours, missing conditions and unsafe wind", () => {
  const q = sample();
  const h = q.environment.freshwater_timing_hours!;
  h[12].storm = true;
  h[15].gustMph = 42;
  h[9].storm = null;
  const r = report(q);
  const plan = r.freshwater_timing_plan!;
  assert(plan.strong_wind && plan.storm && plan.forecast_gap);
  for (const slot of plan.slots) {
    assert(![9, 11, 12, 13, 15].includes(Math.floor(slot.start / 60)));
  }
  for (const v of h) v.storm = null;
  const gap = report(q);
  assert.equal(
    remainingFreshwaterWindows(gap.freshwater_timing_plan!, 0).length,
    0,
  );
  assert(!gap.highlighted_periods?.some(Boolean));
  assert(!gap.timing_insight?.includes("highlighted"));
});
Deno.test("every protected region, context and month preserves original factors and timing regime", () => {
  for (const region_key of CANONICAL_REGION_KEYS) {
    for (const context of ENGINE_CONTEXTS) {
      for (let m = 1; m <= 12; m++) {
        const q = {
          ...sample(),
          context,
          region_key,
          local_date: "2025-" + String(m).padStart(2, "0") + "-15",
        };
        if (
          region_key in anchors && context.startsWith("freshwater") &&
          (m <= 4 || m >= 11)
        ) {
          continue;
        }
        assert.equal(outlook(q), null);
        assert.deepEqual(normalize(q), original(q));
        assert.deepEqual(weather(q), live(q));
      }
    }
  }
});
Deno.test("Tackle Box matches activity, preserves four valid choices and respects surface gates", () => {
  for (const river of [true, false]) {
    for (const t of [28, 38, 44]) {
      for (const variant of ["A", "B"] as const) {
        for (const water_clarity of ["clear", "stained", "dirty"] as const) {
          for (
            const recommendation_goal of ["all_purpose", "big_fish"] as const
          ) {
            const q = sample(river, t, t - 6);
            const score = fast(q);
            const result = gear({
              location: { ...q, state_code: "MI", month: 1 },
              species: river ? "river_trout" : "largemouth_bass",
              water_clarity,
              recommendation_goal,
              context: q.context,
              env_data: q.environment,
            }, { seed: "case", variant });
            const picks = Object.values(result.picks);
            assert.equal(picks.length, 4);
            assert.equal(new Set(picks.map((v) => v.id)).size, 4);
            assert.equal(
              result.scenario_summary.activity_level,
              score >= 70 ? "active" : score <= 35 ? "suppressed" : "neutral",
            );
            for (const pick of picks) {
              assert(pick.why_chosen.trim() && pick.how_to_fish.trim());
              if (
                result.scenario_summary.surface_daily_gate === "closed"
              ) {
                assert(!pick.is_surface);
              }
            }
          }
        }
      }
    }
  }
});
Deno.test("all forecast offsets are deterministic and match report bands across winter transitions", () => {
  for (const date of ["2025-10-29", "2025-12-29", "2026-04-27"]) {
    for (const river of [true, false]) {
      for (let i = 0; i <= 6; i++) {
        const q = sample(river);
        q.local_date = new Date(Date.parse(date) + i * 86400000).toISOString()
          .slice(0, 10);
        const history = Array.from({ length: 21 }, (_, j) => j + 22);
        q.environment.priorMidpoints = priorDays(history, history, i);
        const saved = JSON.stringify(q);
        const r = report(q);
        assert.equal(r.score, fast(q));
        assert.equal(r.band, bandFromScore(r.score));
        assert.deepEqual(r, report(q));
        assert.equal(JSON.stringify(q), saved);
      }
    }
  }
});

Deno.test("a supported winter river can reach Prime while a spike in discharge removes it", () => {
  const q = withWater(packet(48), sample(true, 46, 46));
  q.environment.wind_speed_mph = 10;
  q.environment.cloud_cover_pct = 90;
  q.environment.pressure_history_mb = Array.from(
    { length: 48 },
    (_, i) => 1015 - .08 * i,
  );
  const good = report(q);
  assert.equal(good.band, "Prime");
  assert(good.score >= 80);
  const poor = report(withWater(packet(48, 8000), q));
  assert(poor.score < 65);
  assert(poor.summary_line.includes("flow"));
});

import { usgsReadings } from "../../../supabase/functions/_shared/howFishingEngine/winter/water.ts";
Deno.test("USGS observations need approved status, compatible units, matching ID and clean qualifiers", () => {
  const p = {
    monitoring_location_id: "USGS-04101500",
    parameter_code: "00010",
    unit_of_measure: "degC",
    value: "5",
    approval_status: "Approved",
    time: "2025-01-16T16:00:00Z",
  };
  const readings = usgsReadings({
    features: [
      p,
      { ...p, parameter_code: "00060", unit_of_measure: "ft3/s", value: 2700 },
      { ...p, unit_of_measure: "ft" },
      { ...p, qualifier: "Ice" },
      { ...p, approval_status: "Provisional" },
      { ...p, monitoring_location_id: "USGS-04101000" },
      { ...p, value: "" },
    ].map((properties) => ({ properties })),
  }, "04101500");
  assert.equal(readings.length, 2);
  assert.equal(readings[0].tempF, 41);
  assert.equal(readings[1].flowCfs, 2700);
  assert.equal(
    evidence(withWater({ ...packet(), readings }))?.water?.value,
    41,
  );
});

import { winterAvailability } from "../phase2/availability.ts";
Deno.test("Dillon setup preflight resolves every previously missing row without substituting another region", () => {
  let restored = 0;
  for (
    const [start, length] of [["2023-12-01", 91], ["2024-11-01", 181]] as const
  ) {
    for (let day = 0; day < length; day++) {
      const date = new Date(Date.parse(start) + day * 86400000).toISOString()
        .slice(0, 10);
      const location = {
        latitude: 39.62,
        longitude: -106.05,
        state_code: "CO",
        region_key: "mountain_alpine" as const,
        local_date: date,
        month: Number(date.slice(5, 7)),
        local_timezone: "America/Denver",
      };
      for (
        const context of ["freshwater_river", "freshwater_lake_pond"] as const
      ) {
        for (
          const species of [
            "smallmouth_bass",
            "largemouth_bass",
            "river_trout",
            "pike_musky",
          ] as const
        ) {
          const result = winterAvailability({ location, context, species });
          if (
            species === "smallmouth_bass" ||
            (species === "largemouth_bass" &&
              context === "freshwater_lake_pond")
          ) {
            assert.equal(result, "available");
            restored++;
          } else if (
            species === "pike_musky" ||
            (species === "river_trout" && context === "freshwater_river")
          ) assert.equal(result, "available");
          else assert.equal(result, "unsupported");
        }
      }
    }
  }
  assert.equal(restored, 816);
});

Deno.test("observed cold changes Tackle Box guidance and a measured flow spike cannot become active", () => {
  const q = withWater(packet(32, 7200), sample(true, 45, 45));
  const req = {
    location: { ...q, state_code: "MI", month: 1 },
    species: "river_trout" as const,
    water_clarity: "stained" as const,
    recommendation_goal: "all_purpose" as const,
    context: q.context,
    env_data: q.environment,
  };
  const result = gear(req, { seed: "station", variant: "A" });
  assert.notEqual(result.scenario_summary.activity_level, "active");
  assert.notEqual(result.scenario_summary.confidence, "high");
  for (const p of Object.values(result.picks)) {
    assert.equal(p.is_surface, false);
    assert(p.why_chosen.includes("seam"));
  }
});

import { buildSharedEngineRequestFromEnvData as build } from "../../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts";
Deno.test("edge adapter ignores forged observations and uses only preceding days at each forecast offset", () => {
  const temps = Array.from({ length: 21 }, (_, k) => 20 + k);
  for (let i = 0; i < 7; i++) {
    const date = "2025-01-" + (16 + i);
    const make = (extra: Record<string, unknown>) =>
      build(
        41.8292138,
        -86.2597325,
        date,
        "America/Detroit",
        "freshwater_river",
        { weather: { temp_7day_high: temps, temp_7day_low: temps }, ...extra },
        i,
        { useCalendarDayProfileForToday: true },
      );
    const q = make({
      winterWater: packet(),
      priorMidpoints: Array(14).fill(80),
    });
    assert.deepEqual(
      q.environment.priorMidpoints,
      temps.slice(i, i + 14).reverse(),
    );
    assert.deepEqual(q, make({}));
    assert.equal(outlook(q)?.gauge, null);
  }
});
Deno.test("winter advice preserves specific storm instructions", () => {
  const q = sample(true, 34, 29);
  q.environment.storm_risk_later_today = true;
  const r = report(q);
  assert.equal(r.actionable_tip_tag, "strategy_visibility");
});
