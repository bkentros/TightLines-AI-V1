import { seasonalBracket } from "../config/seasonalInterpolation.ts";
import { FRESHWATER_TEMP_ROWS } from "../config/tempBandsFreshwater.ts";
import type { SharedEngineRequest } from "../contracts/input.ts";
import { lerp, smoothWeatherTransition } from "../score/engineScoreMath.ts";

export type FreshwaterWeatherRegime = {
  cold: number;
  heat: number;
  warmth: number;
  heatRelief: number;
  light: number;
};

function weightedAirTemperature(
  inputs: readonly [number | null | undefined, number][],
): number | null {
  let sum = 0;
  let weight = 0;
  for (const [temp, importance] of inputs) {
    if (temp == null || !Number.isFinite(temp)) continue;
    sum += temp * importance;
    weight += importance;
  }
  return weight > 0 ? sum / weight : null;
}

/**
 * Air-only weather exposure. Regional temperature curves are starting points
 * for weighting weather signals, with broad absolute bounds so a cool day in
 * a hot climate does not become a winter pattern.
 */
export function freshwaterWeatherRegime(
  req: SharedEngineRequest,
): FreshwaterWeatherRegime {
  const env = req.environment;
  const today = env.daily_mean_air_temp_f ?? env.current_air_temp_f;
  const recent = weightedAirTemperature([
    [today, 0.52],
    [env.prior_day_mean_air_temp_f, 0.30],
    [env.day_minus_2_mean_air_temp_f, 0.18],
  ]);
  if (recent == null) {
    return { cold: 0, heat: 0, warmth: 0, heatRelief: 0, light: 0.6 };
  }

  const { from, to, fraction } = seasonalBracket(req.local_date);
  const seasonal = FRESHWATER_TEMP_ROWS[req.region_key];
  const mix = smoothWeatherTransition(0, 1, fraction);
  const coolKnot = lerp(seasonal[from - 1][1], seasonal[to - 1][1], mix);
  const favorableKnot = lerp(seasonal[from - 1][2], seasonal[to - 1][2], mix);
  const coolCenter = Math.max(44, Math.min(55, 0.74 * coolKnot + 17));
  const heatCenter = Math.max(78, Math.min(92, favorableKnot + 6));

  const low = env.daily_low_air_temp_f;
  const high = env.daily_high_air_temp_f;
  const coldExposure = low == null || !Number.isFinite(low)
    ? recent
    : recent + 0.14 * (low - recent);
  const heatExposure = high == null || !Number.isFinite(high)
    ? recent
    : recent + 0.21 * (high - recent);
  const cold = 1 -
    smoothWeatherTransition(coolCenter - 13.5, coolCenter + 8.5, coldExposure);
  const hotNights = smoothWeatherTransition(
    64,
    79,
    low != null && Number.isFinite(low) ? low : recent,
  );
  const heat =
    smoothWeatherTransition(heatCenter - 7, heatCenter + 6, heatExposure) *
    (0.78 + 0.22 * hotNights);
  // Deep, persistent cold weakens how much an isolated afternoon can tell us.
  const usableWarmth = 0.24 + 0.76 * smoothWeatherTransition(24, 45, recent);
  const coldConfidence = 1 - 0.72 * cold *
      (1 -
        smoothWeatherTransition(
          27,
          43,
          high != null && Number.isFinite(high) ? high : recent,
        ));
  return {
    cold,
    heat,
    warmth: cold * usableWarmth * coldConfidence *
      (req.context === "freshwater_river" ? 0.86 : 1),
    heatRelief: heat,
    light: (1 - 0.83 * cold) * (1 - 0.42 * heat) * coldConfidence,
  };
}

/** Small daily score lift from continuous weather evidence, independent of alerts and the clock. */
export function freshwaterDailyTimingSupport(req: SharedEngineRequest): number {
  const regime = freshwaterWeatherRegime(req);
  const env = req.environment;
  const hourly = (env.hourly_air_temp_f ?? []).filter(Number.isFinite);
  const low = env.daily_low_air_temp_f ??
    (hourly.length >= 4 ? Math.min(...hourly) : null);
  const high = env.daily_high_air_temp_f ??
    (hourly.length >= 4 ? Math.max(...hourly) : null);
  const temperatureContrast = low == null || high == null
    ? 0
    : smoothWeatherTransition(3, 17, high - low);
  const thermal = temperatureContrast *
    Math.min(1, regime.warmth + regime.heatRelief);
  const light = env.cloud_cover_pct == null ? 0 : regime.light *
    (0.74 - 0.47 * smoothWeatherTransition(48, 98, env.cloud_cover_pct));
  return 2 * (1 - (1 - thermal) * (1 - light));
}
