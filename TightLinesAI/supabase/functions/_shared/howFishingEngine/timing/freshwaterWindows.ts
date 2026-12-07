import type { SharedEngineRequest } from "../contracts/input.ts";
import { smoothWeatherTransition } from "../score/engineScoreMath.ts";
import type { FreshwaterWeatherRegime } from "./freshwaterWeatherRegime.ts";

const MIN_WINDOW_MINUTES = 45;
const MIN_ADVANTAGE = 0.22;
const COMPARABLE_MARGIN = 0.27;

type WindowReason = "warmer_air" | "cooler_air" | "low_light" | "mixed";
type WindowEvidence = { warmth: number; cooling: number; light: number };

export type FreshwaterTimingHour = {
  minute: number;
  airTempF?: number;
  cloudPct?: number;
  windMph?: number;
  gustMph?: number;
  storm: boolean | null;
};

export type FreshwaterTimingSlot = {
  start: number;
  end: number;
  quality: number;
  evidence?: WindowEvidence;
};

export type FreshwaterTimingPlan = {
  slots: FreshwaterTimingSlot[];
  storm: boolean;
  strong_wind: boolean;
  daylight_available: boolean;
  reason?: WindowReason;
  forecast_gap: boolean;
};

export type FishingWeatherAlert = {
  event: string;
  start: string;
  end: string;
};

export function isThunderstormCode(code: number | null): boolean {
  return code === 95 || code === 96 || code === 99;
}

export function solarMinute(value: string | null | undefined): number | null {
  const time = value?.match(/(?:^|T)(\d{2}):(\d{2})/);
  if (!time || Number(time[1]) > 23 || Number(time[2]) > 59) return null;
  return Number(time[1]) * 60 + Number(time[2]);
}

export function buildFreshwaterTimingPlan(
  environment: SharedEngineRequest["environment"],
  regime: FreshwaterWeatherRegime,
): FreshwaterTimingPlan {
  const hours = environment.freshwater_timing_hours ?? [];
  const sunrise = solarMinute(environment.sunrise_local);
  const sunset = solarMinute(environment.sunset_local);
  const daylight_available = sunrise != null && sunset != null &&
    sunset !== sunrise;
  const plan: FreshwaterTimingPlan = {
    slots: [],
    storm: environment.storm_risk_later_today === true ||
      hours.some((hour) => hour.storm === true),
    strong_wind: false,
    daylight_available,
    forecast_gap: false,
  };
  if (!daylight_available || sunrise == null || sunset == null) return plan;

  const crossesMidnight = sunset < sunrise;
  const solarSet = sunset + (crossesMidnight ? 1440 : 0);
  const daylight = crossesMidnight
    ? [[0, Math.min(1440, sunset + 30)], [Math.max(0, sunrise - 30), 1440]]
    : [[Math.max(0, sunrise - 30), Math.min(1440, sunset + 30)]];
  if (crossesMidnight && daylight[0][1] >= daylight[1][0]) {
    daylight.splice(0, daylight.length, [0, 1440]);
  }
  const byMinute = new Map(hours.map((hour) => [hour.minute, hour]));
  const daylightTemps = hours.filter((hour) =>
    daylight.some(([start, end]) =>
      hour.minute < end && hour.minute + 60 > start
    )
  ).flatMap((hour) => hour.airTempF == null ? [] : [hour.airTempF]);
  const mean = daylightTemps.length >= 3
    ? daylightTemps.reduce((sum, value) => sum + value, 0) /
      daylightTemps.length
    : null;

  const sunStrength = (minute: number) => {
    const solarMinute = crossesMidnight && minute < sunrise
      ? minute + 1440
      : minute;
    const daylightPosition = Math.max(
      0,
      Math.min(1, (solarMinute - sunrise) / (solarSet - sunrise)),
    );
    return Math.sin(Math.PI * daylightPosition);
  };
  const daylightWarmth = 0.50 +
    0.50 * smoothWeatherTransition(420, 780, solarSet - sunrise);
  const solarExposure = (minute: number) => {
    const cloud = byMinute.get(minute)?.cloudPct;
    // Give an unknown sky only partial support as a source of solar warmth.
    const transmission = cloud == null ? 0.38 : 1 - 0.82 * cloud / 100;
    return sunStrength(minute + 30) * transmission;
  };

  const daylightSlots = daylight.flatMap(([firstLight, lastLight]) => {
    const slots = [];
    for (
      let minute = Math.floor(firstLight / 60) * 60;
      minute < lastLight;
      minute += 60
    ) {
      slots.push({
        minute,
        start: Math.max(firstLight, minute),
        end: Math.min(lastLight, minute + 60),
      });
    }
    return slots;
  });
  for (const { minute, start, end } of daylightSlots) {
    const hour = byMinute.get(minute);
    const wind = (hour?.gustMph ?? 0) >= 35 || (hour?.windMph ?? 0) >= 25;
    plan.strong_wind ||= wind;
    const missing = hour?.storm == null ||
      (hour.gustMph == null && hour.windMph == null);
    plan.forecast_gap ||= missing || hour?.airTempF == null ||
      hour?.cloudPct == null;
    const nearThunder = [minute - 60, minute, minute + 60].some((m) =>
      byMinute.get(m)?.storm === true
    );
    if (missing || wind || nearThunder) continue;

    const middle = (start + end) / 2;
    const immediateAir = hour.airTempF;
    const priorAir = byMinute.get(minute - 60)?.airTempF;
    const olderAir = byMinute.get(minute - 120)?.airTempF;
    const sustainedAir = immediateAir == null
      ? null
      : 0.52 * immediateAir + 0.30 * (priorAir ?? immediateAir) +
        0.18 * (olderAir ?? priorAir ?? immediateAir);
    const warmSupport = mean == null || sustainedAir == null
      ? 0
      : Math.tanh((sustainedAir - mean) / 5);
    const coolSupport = mean == null || immediateAir == null
      ? 0
      : Math.tanh((mean - immediateAir) / 6);
    const recentSun = 0.50 * solarExposure(minute) +
      0.32 * solarExposure(minute - 60) +
      0.18 * solarExposure(minute - 120);
    const solar = sunStrength(middle);
    const cloud = hour.cloudPct == null
      ? 0.42
      : smoothWeatherTransition(15, 96, hour.cloudPct);
    const lowLight = 0.94 * (1 - solar) * (1 - 0.83 * cloud) + 0.34 * cloud;
    const evidence = {
      warmth: regime.warmth *
        (0.90 * warmSupport + 0.40 * recentSun * daylightWarmth),
      cooling: regime.heatRelief * 0.95 * coolSupport,
      light: regime.light * lowLight,
    };
    const quality = evidence.warmth + evidence.cooling + evidence.light;
    plan.slots.push({ start, end, quality, evidence });
  }
  return plan;
}

export function remainingFreshwaterWindows(
  plan: FreshwaterTimingPlan,
  earliestMinute: number,
  blocked: readonly { start: number; end: number }[] = [],
): FreshwaterTimingSlot[] {
  const upcoming = plan.slots.filter((slot) =>
    slot.end > earliestMinute &&
    !blocked.some((alert) =>
      alert.start < slot.end && alert.end > Math.max(slot.start, earliestMinute)
    )
  );
  if (!upcoming.length) return [];
  const best = Math.max(...upcoming.map((slot) => slot.quality));
  const worst = Math.min(...upcoming.map((slot) => slot.quality));
  if (best < MIN_ADVANTAGE || best - worst < MIN_ADVANTAGE) return [];

  const threshold = Math.max(MIN_ADVANTAGE, best - COMPARABLE_MARGIN);
  const windows: FreshwaterTimingSlot[] = [];
  const append = (
    slot: FreshwaterTimingSlot,
    start: number,
    end: number,
    peak: number,
  ) => {
    start = Math.max(start, earliestMinute);
    if (end <= start) return;
    const last = windows.at(-1);
    if (last?.end !== start) {
      windows.push({ start, end, quality: peak, evidence: slot.evidence });
      return;
    }
    if (last.evidence && slot.evidence) {
      const fraction = (end - start) / (end - last.start);
      last.evidence = {
        warmth: last.evidence.warmth * (1 - fraction) +
          slot.evidence.warmth * fraction,
        cooling: last.evidence.cooling * (1 - fraction) +
          slot.evidence.cooling * fraction,
        light: last.evidence.light * (1 - fraction) +
          slot.evidence.light * fraction,
      };
    }
    last.end = end;
    last.quality = Math.max(last.quality, peak);
  };

  // Interpolate at a safe hour's edges so a small input change moves the
  // boundary by minutes. Missing or hazardous hours break the interpolation.
  for (const [index, slot] of upcoming.entries()) {
    const midpoint = (slot.start + slot.end) / 2;
    const prior = upcoming[index - 1];
    const following = upcoming[index + 1];
    const edge = (neighbor: FreshwaterTimingSlot, minute: number) => {
      const otherMidpoint = (neighbor.start + neighbor.end) / 2;
      const fraction = (minute - midpoint) / (otherMidpoint - midpoint);
      return slot.quality + fraction * (neighbor.quality - slot.quality);
    };
    const samples = [
      [
        slot.start,
        prior?.end === slot.start ? edge(prior, slot.start) : slot.quality,
      ],
      [midpoint, slot.quality],
      [
        slot.end,
        following?.start === slot.end
          ? edge(following, slot.end)
          : slot.quality,
      ],
    ];
    for (let i = 0; i < samples.length - 1; i++) {
      let [start, first] = samples[i];
      let [end, last] = samples[i + 1];
      const peak = Math.max(first, last);
      if (peak < threshold) continue;
      if (first < threshold) {
        start += (end - start) * (threshold - first) / (last - first);
      }
      if (last < threshold) {
        end = start + (end - start) * (threshold - first) / (last - first);
      }
      append(slot, start, end, peak);
    }
  }
  return windows.map((window) => ({
    ...window,
    start: Math.ceil(window.start),
    end: Math.floor(window.end),
  })).filter((window) => window.end - window.start >= MIN_WINDOW_MINUTES)
    .sort((a, b) => b.quality - a.quality || a.start - b.start)
    .slice(0, 2).sort((a, b) => a.start - b.start);
}

export function freshwaterWindowReason(
  windows: readonly FreshwaterTimingSlot[],
  fallback?: WindowReason,
): WindowReason | undefined {
  const evidence = windows.flatMap((window) =>
    window.evidence ? [window.evidence] : []
  );
  if (!evidence.length) return fallback;
  const strength = (field: keyof WindowEvidence) =>
    evidence.reduce((sum, window) => sum + Math.max(0, window[field]), 0);
  const ranked: [WindowReason, number][] = [
    ["warmer_air", strength("warmth")],
    ["cooler_air", strength("cooling")],
    ["low_light", strength("light")],
  ];
  ranked.sort((a, b) => b[1] - a[1]);
  return ranked[1][1] >= 0.68 * ranked[0][1] ? "mixed" : ranked[0][0];
}

export function localFishingClock(date: Date, timezone: string): {
  date: string;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (name: string) =>
    parts.find((entry) => entry.type === name)?.value;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    minute: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

export function alertMinutesForDate(
  alerts: readonly FishingWeatherAlert[],
  targetDate: string,
  timezone: string,
): { start: number; end: number }[] {
  return alerts.flatMap((alert) => {
    const start = localFishingClock(new Date(alert.start), timezone);
    const end = localFishingClock(new Date(alert.end), timezone);
    if (start.date > targetDate || end.date < targetDate) return [];
    return [{
      start: start.date < targetDate ? 0 : start.minute,
      end: end.date > targetDate ? 1440 : end.minute,
    }];
  });
}
