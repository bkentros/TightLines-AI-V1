// Offline candidate. Two consumers share a single interpretation of winter evidence.
import { memory, season, thermal as lakeThermal } from "../candidate.ts";
import { evidence, type Request } from "./water.ts";
import { buildSharedNormalizedOutput as original } from "../../../supabase/functions/_shared/howFishingEngine/normalize/buildNormalized.ts";
import {
  bandFromScore,
  scoreDay as originalScore,
  type ScoreDayOptions,
} from "../../../supabase/functions/_shared/howFishingEngine/score/scoreDay.ts";
import {
  clampEngineScore as clamp,
  lerp,
  smoothWeatherTransition as ramp,
} from "../../../supabase/functions/_shared/howFishingEngine/score/engineScoreMath.ts";
import {
  freshwaterDailyTimingSupport as originalTiming,
  freshwaterWeatherRegime as originalRegime,
} from "../../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";
import type {
  SharedNormalizedOutput,
  TemperatureNormalized,
} from "../../../supabase/functions/_shared/howFishingEngine/contracts/mod.ts";

export function outlook(req: Request) {
  const river = req.context === "freshwater_river";
  if (!river && req.context !== "freshwater_lake_pond") return null;
  const s = season(req.local_date, req.region_key), h = memory(req);
  if (!s?.share || !h) return null;
  const gauge = evidence(req), water = gauge?.water;
  const complete = h.d7 != null && h.d14 != null;
  const recent = Math.min(h.today, h.recent);
  const signal = river
    ? lerp(Math.min(h.today, h.exposure), recent, .72)
    : Math.min(h.today, h.exposure);
  const recovery = complete
    ? ramp(30, 41, signal) * ramp(26, 38, river ? h.d3 ?? h.d7! : h.d7!)
    : 0;
  const lag = ramp(3, 12, h.today - h.exposure);
  // A thaw plus recent precipitation is a runoff risk proxy, never a snowpack observation.
  const wet = Math.max(
    ramp(.1, .65, req.environment.precip_24h_in ?? 0),
    ramp(.3, 1.4, req.environment.precip_72h_in ?? 0),
  );
  const melt = river && h.d7 != null && !gauge?.stable
    ? (1 - ramp(29, 36, h.d7)) * ramp(33, 43, h.today) * wet
    : 0;
  const shock = water?.prior != null
    ? ramp(2, 6, Math.abs(water.value - water.prior))
    : 0;
  const cold = water
    ? 1 - ramp(33, 49, water.value)
    : 1 - ramp(river ? 25 : 30, s.neutral + 6, signal);
  const flowStress = gauge?.disrupted ? 1 : gauge?.low ? .45 : melt;
  const sparse = !complete && !water;
  const confidence =
    sparse || (!water && lag > .55) || flowStress > .5 || shock > .5 ||
      (water && water.prior == null)
      ? "limited"
      : water
      ? "observed"
      : "weather";
  return {
    river,
    s,
    h,
    gauge,
    water,
    signal,
    lag,
    recovery,
    melt,
    shock,
    cold,
    flowStress,
    sparse,
    confidence,
  };
}
type Outlook = NonNullable<ReturnType<typeof outlook>>;
// Side table avoids changing the serialized production contracts or sharing
// mutable "current location" state between concurrent analyses.
const details = new WeakMap<SharedNormalizedOutput, Outlook>();

function adjust(
  t: TemperatureNormalized,
  req: Request,
  w: Outlook,
): TemperatureNormalized {
  const lake = lakeThermal(req, t);
  if (!w.river && !w.water) return lake;
  const { s, water } = w;
  let value = lake.final_score;
  if (w.river) {
    // Faster recovery for flowing water. Preserve negative air shocks and require
    // agreement between recent and longer windows before crediting a mild spell.
    const recovery = (.20 + .75 * w.recovery) * (1 - .60 * w.lag) *
      (1 - w.flowStress);
    value = lerp(value, t.final_score, recovery);
  }
  if (water) {
    // Keep raw air in the air contract. The measured adjustment is disclosed
    // separately. A single reading has less weight than a paired history.
    const thermal = -1.55 + 2.85 * ramp(32, 47, water.value) -
      1.7 * ramp(66, 80, water.value) - .85 * w.shock;
    const weight = water.prior == null ? .48 : .86;
    value = lerp(value, thermal, s.share * weight);
  }
  const final = clamp(value);
  if (final === t.final_score && !water) return t;
  const label = final < -.5
    ? (t.band_label === "very_cold" ? "very_cold" : "cool")
    : final < .25
    ? "near_optimal"
    : "optimal";
  return {
    ...lake,
    final_score: final,
    band_score: clamp(lake.band_score + final - lake.final_score),
    band_label: label,
    trend_adjustment: water ? 0 : lake.trend_adjustment,
  };
}
export function buildSharedNormalizedOutput(req: Request) {
  const n = original(req), w = outlook(req);
  if (!w) return n;
  const t = n.normalized.temperature;
  if (t?.source_quality === "daily_air_proxy") {
    n.normalized.temperature = adjust(t, req, w);
  }
  const flow = n.normalized.runoff_flow_disruption;
  if (w.river && flow) {
    if (w.flowStress > 0) {
      const penalty = w.gauge?.disrupted
        ? -1.4
        : w.gauge?.low
        ? -.45
        : -.95 * w.melt;
      const adjusted = clamp(
        lerp(flow.score, Math.min(flow.score, penalty), w.s.share),
      );
      n.normalized.runoff_flow_disruption = {
        score: adjusted,
        label: w.gauge?.low
          ? "low"
          : adjusted <= -1
          ? "elevated"
          : adjusted < 0
          ? "slightly_elevated"
          : flow.label,
        detail: w.gauge?.disrupted
          ? "measured_rise_or_high_flow"
          : w.gauge?.low
          ? "measured_low_flow"
          : "possible_thaw_runoff",
      };
    } else if (w.gauge?.stable && flow.score >= 0) {
      n.normalized.runoff_flow_disruption = {
        score: clamp(lerp(flow.score, .7, w.s.share)),
        label: "stable",
        detail: "measured_stable_in_range",
      };
    }
  }
  details.set(n, w);
  return n;
}

export function scoreDay(
  n: SharedNormalizedOutput,
  options: ScoreDayOptions = {},
) {
  const base = originalScore(n, options), w = details.get(n);
  if (!w || options.mode === "legacy") return base;
  const { water, gauge, river, s } = w;
  const helpers = base.contributions.filter((x) =>
    x.key !== "temperature_condition"
  );
  const support = helpers.filter((x) => x.weightedContribution >= 5).length;
  const corroborated =
    helpers.filter((x) => x.weightedContribution >= 3).length >= 2;
  // A good window needs corroboration. Prime needs sustained warmth or a
  // representative temperature. Reserve the top tier for paired observations.
  const thermalSupport = water
    ? water.value >= 37 && water.value < 65 && w.shock < .5
    : w.recovery >= (river ? .48 : .72) && w.lag < .5;
  const verified = water?.prior != null && thermalSupport &&
    (!river || gauge?.stable);
  let limit = verified && support >= 3
    ? 100
    : thermalSupport && support >= 2
    ? 89
    : corroborated
    ? 76
    : 64;
  if (w.sparse || w.shock > .65 || w.flowStress > .5) {
    limit = Math.min(limit, 64);
  }
  if (!water && w.h.today <= 32 && w.signal <= 30) {
    limit = Math.min(limit, river ? 63 : 54);
  }
  if (water && water.value <= 33.5) limit = Math.min(limit, river ? 59 : 49);
  if (!river && !water && w.lag > .6) limit = Math.min(limit, 64);
  // Never lift an existing weather or missing-data ceiling.
  const score = Math.min(base.score, Math.round(lerp(100, limit, s.share)));
  return { ...base, score, band: bandFromScore(score) };
}

export function freshwaterWeatherRegime(req: Request) {
  const live = originalRegime(req), w = outlook(req);
  if (!w) return live;
  const pressure = Math.max(w.cold, w.flowStress, w.shock);
  // Air-only cold persists longer in still water. A matched water reading
  // can relax that constraint. Do not infer a thaw from a single warm high.
  const cold = lerp(
    live.cold,
    !w.river && !w.water ? Math.max(live.cold, pressure) : pressure,
    w.s.share,
  );
  const warmth = live.warmth *
    (1 -
      w.s.share *
        Math.max(
          w.flowStress,
          w.shock,
          w.water ? .7 : w.lag * (w.river ? .45 : .85),
        ));
  return {
    ...live,
    cold,
    warmth,
    light: live.light * (1 - w.s.share * pressure * .35),
  };
}
export function freshwaterDailyTimingSupport(req: Request) {
  const live = originalTiming(req), w = outlook(req);
  if (!w) return live;
  return live * (1 - w.s.share * Math.max(w.flowStress, w.shock, w.cold * .4));
}
