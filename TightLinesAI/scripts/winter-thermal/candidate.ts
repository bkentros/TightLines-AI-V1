// Offline only. The scoped import map replaces one dependency of analyzeSharedConditions.
// Neither the production request contract nor any shipped module imports this file.
import { freshwaterWeatherRegime as liveRegime } from "../../supabase/functions/_shared/howFishingEngine/timing/freshwaterWeatherRegime.ts";
import { buildSharedNormalizedOutput as baseline } from "../../supabase/functions/_shared/howFishingEngine/normalize/buildNormalized.ts";
import type {
  RegionKey,
  SharedEngineRequest,
  TemperatureNormalized,
} from "../../supabase/functions/_shared/howFishingEngine/contracts/mod.ts";
import {
  clampEngineScore,
  lerp,
  pieceLinear,
  smoothWeatherTransition as smooth,
} from "../../supabase/functions/_shared/howFishingEngine/score/engineScoreMath.ts";

// Experimental air midpoint (F) at which sustained conditions stop suppressing
// the open-water outlook. Nov, Dec, Jan, Feb, Mar, Apr. Not water or ice estimates.
export const anchors = {
  great_lakes_upper_midwest: [43, 39, 38, 38, 40, 44],
  northeast: [44, 40, 39, 39, 41, 45],
  midwest_interior: [45, 41, 40, 40, 43, 47],
  mountain_west: [42, 39, 37, 38, 40, 43],
  mountain_alpine: [40, 37, 36, 36, 38, 41],
  inland_northwest: [43, 40, 38, 39, 41, 44],
  alaska: [39, 37, 36, 36, 37, 40],
} as const satisfies Partial<
  Record<RegionKey, readonly [number, number, number, number, number, number]>
>;

type History = readonly (number | null)[];
type WinterRequest = SharedEngineRequest & {
  environment: { priorMidpoints?: History };
};

// Same day-14 origin as buildFromEnvData. Never substitute the last available
// forecast for a missing day. History is newest first, preserving missing slots.
export function priorDays(
  high: readonly unknown[],
  low: readonly unknown[],
  offset: number,
): History {
  if (!Number.isInteger(offset) || offset < 0 || offset > 6) {
    throw new RangeError("forecast day 0–6 required");
  }
  return Array.from({ length: 14 }, (_, i) => {
    const h = high[13 + offset - i], l = low[13 + offset - i];
    return typeof h === "number" && typeof l === "number" &&
        Number.isFinite(h) && Number.isFinite(l) && h >= l && l >= -100 &&
        h <= 140
      ? (h + l) / 2
      : null;
  });
}

export function season(date: string, key: RegionKey) {
  if (!Object.hasOwn(anchors, key) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }
  const now = Date.parse(date + "T00:00:00Z");
  if (
    !Number.isFinite(now) || new Date(now).toISOString().slice(0, 10) !== date
  ) return null;
  const m = Number(date.slice(5, 7));
  if (m >= 5 && m <= 10) return null;
  const y = Number(date.slice(0, 4)) - (m <= 4 ? 1 : 0);
  const points = anchors[key as keyof typeof anchors];
  // Endpoints pin the curve to the production result outside the season.
  const dates = [
    Date.UTC(y, 10, 1),
    ...points.map((_, i) => Date.UTC(y, 10 + i, 15)),
    Date.UTC(y + 1, 4, 1),
  ];
  const i = dates.findIndex((d) => d > now) - 1;
  const f = smooth(dates[i], dates[i + 1], now);
  const values = [points[0], ...points, points[5]];
  const influence = [0, .42, 1, 1, 1, .75, .28, 0];
  return {
    neutral: lerp(values[i], values[i + 1], f),
    share: lerp(influence[i], influence[i + 1], f),
  };
}

export function memory(req: WinterRequest) {
  const e = req.environment, today = e.daily_mean_air_temp_f;
  if (today == null || !Number.isFinite(today) || today < -100 || today > 140) {
    return null;
  }
  const days = Array.from({ length: 14 }, (_, i) => {
    // When the archive is available its paired validation supersedes raw means.
    const value = e.priorMidpoints?.length === 14
      ? e.priorMidpoints[i]
      : i === 0
      ? e.prior_day_mean_air_temp_f
      : i === 1
      ? e.day_minus_2_mean_air_temp_f
      : null;
    return value != null && Number.isFinite(value) && value >= -100 &&
        value <= 140
      ? value
      : null;
  });
  // Don't replace missing observations with zeros or recent warmth.
  const mean = (n: number, min: number) => {
    const valid = days.slice(0, n).filter((v): v is number => v != null);
    return valid.length < min
      ? null
      : valid.reduce((s, x) => s + x, 0) / valid.length;
  };
  const d3 = mean(3, 2), d7 = mean(7, 5), d14 = mean(14, 10);
  const recent = (today * 2 + (days[0] ?? today) + (days[1] ?? today)) / 4;
  // Overlapping windows intentionally give yesterday more weight than day -14.
  // Unobserved windows may retain present cold but cannot establish a thaw.
  const fallback = Math.min(today, 32);
  const exposure = .40 * recent + .25 * (d3 ?? fallback) +
    .20 * (d7 ?? fallback) + .15 * (d14 ?? fallback);
  return { today, recent, d3, d7, d14, exposure };
}

export function winterSignal(req: WinterRequest) {
  if (
    req.context !== "freshwater_lake_pond" && req.context !== "freshwater_river"
  ) return null;
  const s = season(req.local_date, req.region_key), h = memory(req);
  if (!s || !s.share || !h) return null;
  const signal = Math.min(h.today, h.exposure);
  // Permit an earlier recovery when both the preceding week and fortnight
  // corroborate the recent warmth. One pleasant afternoon cannot unlock it.
  const sustained = h.d7 === null || h.d14 === null
    ? 0
    : smooth(31, 40, h.d7) * smooth(28, 38, h.d14) *
      smooth(32, s.neutral + 4, signal);
  // A sparse spring/fall history cannot establish a freeze either. Fade
  // back to the original model when all recent readings are well above
  // the shoulder-season neutral point. Deep winter still requires history.
  const sparseRelease = (1 - smooth(.3, .75, s.share)) *
    smooth(
      s.neutral + 2,
      s.neutral + 7,
      Math.min(h.today, h.recent, h.d3 ?? -100),
    );
  const recovery = h.d7 === null || h.d14 === null
    ? sparseRelease
    : Math.max(sustained, smooth(s.neutral + 4, s.neutral + 13, signal));
  const share = s.share * (1 - recovery);
  if (!share) return null;
  return { s, h, signal, share, recovery };
}

// Only the Tackle Box draw imports this substitute. Preserve its weather,
// species, presentation, daylight and eligibility rules.
export function freshwaterWeatherRegime(req: WinterRequest) {
  const live = liveRegime(req), w = winterSignal(req);
  if (!w) return live;
  const cold = 1 - smooth(w.s.neutral - 4, w.s.neutral + 10, w.signal);
  return {
    ...live,
    cold: lerp(live.cold, Math.max(live.cold, cold), w.share),
    warmth: live.warmth * (1 - cold * w.share),
  };
}

export function thermal(
  req: WinterRequest,
  t: TemperatureNormalized,
): TemperatureNormalized {
  const w = winterSignal(req);
  if (!w || t.source_quality !== "daily_air_proxy") return t;
  const { s, h, signal, share } = w;
  const raw = signal <= 32
    ? pieceLinear(signal, 18, 32, -2, -.75)
    : signal <= s.neutral
    ? pieceLinear(signal, 32, s.neutral, -.75, 0)
    : pieceLinear(signal, s.neutral, s.neutral + 15, 0, 1.6);
  // The open-water curve limits favorable credit. Never undo a stronger
  // existing penalty (including shocks), nor add points to a protected day.
  // Independently derive how much favorable thermal credit is supported. A
  // sustained thaw can lift the constraint without forcing a high score.
  const limited = lerp(
    h.d7 == null || h.d14 == null ? Math.min(0, raw) : raw,
    2,
    w.recovery,
  );
  const final = clampEngineScore(
    lerp(t.final_score, Math.min(t.final_score, limited), s.share),
  );
  const band = clampEngineScore(
    lerp(t.band_score, Math.min(t.band_score, limited), s.share),
  );
  if (final === t.final_score && band === t.band_score) return t;
  // A low multi-day score is not evidence of a warm midday window.
  // Only retain very_cold if the daily evaluator independently chose it.
  const band_label = t.band_label === "very_cold"
    ? "very_cold"
    : band <= -.5
    ? "cool"
    : band < .25
    ? "near_optimal"
    : "optimal";
  return {
    ...t,
    band_score: band,
    final_score: final,
    band_label: signal < s.neutral + 7 &&
        (share >= .5 || (final <= .5 && t.final_score > .5))
      ? band_label
      : t.band_label,
    trend_adjustment: t.trend_adjustment > 0
      ? clampEngineScore(t.trend_adjustment * (1 - share))
      : t.trend_adjustment,
    regional_calibration_adjustment: clampEngineScore(
      (t.regional_calibration_adjustment ?? 0) * (1 - share),
    ),
  };
}

export function buildSharedNormalizedOutput(req: WinterRequest) {
  const norm = baseline(req);
  const t = norm.normalized.temperature;
  if (!t) return norm;
  const next = thermal(req, t);
  return next === t
    ? norm
    : { ...norm, normalized: { ...norm.normalized, temperature: next } };
}
