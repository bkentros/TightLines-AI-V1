import { strict as assert } from "node:assert";
import {
  anchors,
  buildSharedNormalizedOutput as candidate,
  freshwaterWeatherRegime as tackle,
  memory,
  priorDays,
  season,
  winterSignal,
} from "./candidate.ts";
import { freshwaterWeatherRegime as liveTackle } from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";
import { buildSharedNormalizedOutput as baseline } from "../../supabase/functions/_shared/howFishingEngine/normalize/buildNormalized.ts";
import { buildSharedEngineRequestFromEnvData as build } from "../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts";
import { CANONICAL_REGION_KEYS } from "../../supabase/functions/_shared/howFishingEngine/contracts/region.ts";
import { ENGINE_CONTEXTS } from "../../supabase/functions/_shared/howFishingEngine/contracts/context.ts";
import {
  runHowFishingReport,
  runHowFishingScoreOnly,
} from "../../supabase/functions/_shared/howFishingEngine/runHowFishingReport.ts";
import { analyzeSharedConditions } from "../../supabase/functions/_shared/howFishingEngine/analyzeSharedConditions.ts";

function sample(today = 42, old = 24) {
  const high = Array(21).fill(old + 5), low = Array(21).fill(old - 5);
  high[14] = today + 5;
  low[14] = today - 5;
  const r = build(
    44.76,
    -85.62,
    "2026-01-15",
    "America/Detroit",
    "freshwater_lake_pond",
    {
      weather: {
        temp_7day_high: high,
        temp_7day_low: low,
        pressure_48hr: Array(48).fill(1015),
        wind_speed: 7,
        cloud_cover: 65,
        precip_7day_daily: Array(21).fill(0),
      },
    },
  );
  return {
    ...r,
    environment: { ...r.environment, priorMidpoints: priorDays(high, low, 0) },
  };
}
Deno.test("all regions, contexts and months preserve protected normalization and Tackle Box weather", () => {
  const ref = sample();
  assert.equal(Object.keys(anchors).length, 7);
  for (const region_key of CANONICAL_REGION_KEYS) {
    for (const context of ENGINE_CONTEXTS) {
      for (let m = 1; m <= 12; m++) {
        const req = {
          ...ref,
          context,
          region_key,
          local_date: "2028-" + String(m).padStart(2, "0") + "-15",
        };
        const live = baseline(req), next = candidate(req);
        const allowed = region_key in anchors &&
          context.startsWith("freshwater_") && (m <= 4 || m >= 11);
        if (!allowed) {
          assert.deepEqual(next, live);
          assert.deepEqual(tackle(req), liveTackle(req));
        } else {
          assert(winterSignal(req));
          assert(tackle(req).cold >= liveTackle(req).cold);
          assert.deepEqual({
            ...next.normalized,
            temperature: live.normalized.temperature,
          }, live.normalized);
        }
      }
    }
  }
});
Deno.test("calendar interpolation is continuous through month, year, leap day and season edges", () => {
  for (const key of CANONICAL_REGION_KEYS.filter((k) => k in anchors)) {
    let prev = 0;
    for (let i = 0; i < 370; i++) {
      const d = new Date(Date.UTC(2027, 9, 30 + i)).toISOString().slice(0, 10);
      const share = season(d, key)?.share ?? 0;
      assert(Math.abs(share - prev) < .05, d);
      prev = share;
    }
    assert.equal(season("2028-01-15", key)?.share, 1);
    assert.equal(season("2028-02-29", key)!.share > 0, true);
    assert.equal(season("2027-02-29", key), null);
    assert.equal(season("2028-05-01", key), null);
  }
});
Deno.test("all seven offsets end on the preceding day, with no future leakage", () => {
  const temps = Array.from({ length: 21 }, (_, i) => i + 15);
  for (let offset = 0; offset <= 6; offset++) {
    const observed = priorDays(temps, temps, offset);
    assert.deepEqual(observed, temps.slice(offset, 14 + offset).reverse());
    const changed = temps.map((t, i) => i >= 14 + offset ? 99 : t);
    assert.deepEqual(observed, priorDays(changed, changed, offset));
  }
  assert.throws(() => priorDays([], [], 7));
  assert.equal(priorDays([1], [5], 0)[13], null);
  assert.equal(priorDays([0], [0], 0)[13], 0);
});
Deno.test("a sustained thaw earns more support than a warm day after a freeze", () => {
  const brief = sample(43, 22), warm = sample(43, 43);
  const score = (q: typeof brief) =>
    candidate(q).normalized.temperature!.final_score;
  assert(score(brief) < 0 && score(warm) > 0);
  assert(tackle(brief).cold > tackle(warm).cold);
  const recent = sample(43, 43);
  const oldCold = {
    ...recent,
    environment: {
      ...recent.environment,
      priorMidpoints: [...Array(7).fill(43), ...Array(7).fill(10)],
    },
  };
  assert(score(oldCold) < score(recent));
  assert.equal(memory(oldCold)?.d14, 26.5);
  assert.equal(memory(oldCold)?.d7, 43);
  assert.equal(memory(oldCold)?.d3, 43);
  assert.equal(memory(oldCold)?.recent, 43);
  assert.equal(
    candidate(brief).normalized.temperature?.shock_label,
    baseline(brief).normalized.temperature?.shock_label,
  );
});
Deno.test("incomplete records never invent a warm history, invalid means bypass the candidate", () => {
  const req = sample(43, 43);
  const sparse = {
    ...req,
    environment: { ...req.environment, priorMidpoints: [null, NaN] },
  };
  assert.equal(memory(sparse)?.d7, null);
  assert.equal(memory(sparse)?.d14, null);
  assert(candidate(sparse).normalized.temperature!.final_score <= 0);
  const missing = {
    ...req,
    environment: {
      ...req.environment,
      daily_mean_air_temp_f: null,
      current_air_temp_f: 41,
    },
  };
  assert.deepEqual(candidate(missing), baseline(missing));
  assert.deepEqual(tackle(missing), liveTackle(missing));
});
Deno.test("protected score bounds, no thermal increases, no mutation, full and fast reports agree", () => {
  for (const region_key of CANONICAL_REGION_KEYS.filter((k) => k in anchors)) {
    for (
      const context of ["freshwater_lake_pond", "freshwater_river"] as const
    ) {
      for (
        const [f, old] of [
          [-30, -30],
          [18, 18],
          [28, 28],
          [35, 30],
          [42, 22],
          [45, 45],
          [52, 45],
          [65, 65],
          [25, 50],
        ]
      ) {
        const req = { ...sample(f, old), region_key, context };
        const before = JSON.stringify(req);
        const t = candidate(req).normalized.temperature!;
        assert(
          t.final_score >= -2 &&
            t.final_score <= baseline(req).normalized.temperature!.final_score,
        );
        assert.equal(
          runHowFishingReport(req).score,
          runHowFishingScoreOnly(req),
        );
        assert.equal(JSON.stringify(req), before);
      }
    }
  }
});
Deno.test("the shared analysis agrees with the selected model", () => {
  const req = sample(39, 32);
  assert.notDeepEqual(candidate(req), baseline(req));
  assert.deepEqual(
    analyzeSharedConditions(req).norm,
    Deno.args.includes("candidate") ? candidate(req) : baseline(req),
  );
});

Deno.test("calendar-day forecast slots use identical report and chip scoring across new year", () => {
  const dates = Array.from(
    { length: 7 },
    (_, i) => new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10),
  );
  for (const context of ["freshwater_lake_pond", "freshwater_river"] as const) {
    for (const [offset, date] of dates.entries()) {
      const high = Array.from({ length: 21 }, (_, i) => i + 25);
      const low = high.map((v) => v - 10);
      const run = () => {
        const req = build(
          44.76,
          -85.62,
          date,
          "America/Detroit",
          context,
          {
            weather: {
              temp_7day_high: high,
              temp_7day_low: low,
              cloud_cover: 60,
              wind_speed: 8,
              pressure_48hr: Array(48).fill(1015),
              precip_7day_daily: Array(21).fill(0),
            },
          },
          offset,
          { useCalendarDayProfileForToday: true },
        );
        const environment = {
          ...req.environment,
          priorMidpoints: priorDays(high, low, offset),
        };
        const request = { ...req, environment };
        assert.equal(memory(request)?.today, 34 + offset);
        assert.equal(memory(request)?.d14, 26.5 + offset);
        const score = runHowFishingScoreOnly(request);
        assert.equal(score, runHowFishingReport(request).score);
        return score;
      };
      const expected = run();
      high.fill(100, 15 + offset);
      low.fill(95, 15 + offset);
      assert.equal(run(), expected);
    }
  }
});

Deno.test("thermal history alone cannot introduce an unsupported warmth anchor", () => {
  const req = {
    ...sample(18.15, 18.15),
    region_key: "mountain_alpine" as const,
    local_date: "2026-02-11",
  };
  const adjusted = candidate(req).normalized.temperature!;
  assert(adjusted.final_score < 0);
  assert.equal(adjusted.band_label, "cool");
  assert.notEqual(
    runHowFishingReport(req).timing_debug?.anchor_driver,
    "seek_warmth",
  );
});
Deno.test("a warm April river with only two prior readings keeps its existing score inputs", () => {
  const r = sample(52, 52);
  const req = {
    ...r,
    local_date: "2026-04-15",
    context: "freshwater_river" as const,
    environment: {
      ...r.environment,
      priorMidpoints: [],
      day_minus_2_mean_air_temp_f: 51,
    },
  };
  assert.deepEqual(candidate(req), baseline(req));
  assert.deepEqual(tackle(req), liveTackle(req));
});
