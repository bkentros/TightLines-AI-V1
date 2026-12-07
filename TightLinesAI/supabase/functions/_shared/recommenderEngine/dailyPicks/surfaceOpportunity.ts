import type { SharedEngineRequest } from "../../howFishingEngine/contracts/input.ts";
import { smoothWeatherTransition as ramp } from "../../howFishingEngine/score/engineScoreMath.ts";
import {
  type FreshwaterTimingPlan,
  solarMinute,
} from "../../howFishingEngine/timing/freshwaterWindows.ts";
import type { DailyScenario } from "./buildDailyScenario.ts";

type Window = { start: number; end: number };

export function surfaceOpportunity(args: {
  env: SharedEngineRequest["environment"];
  timing: FreshwaterTimingPlan;
  species: DailyScenario["species"];
  fallbackWind: number | null;
  fallbackCloud: number;
  today: number | null | undefined;
  coldExposure: number;
  heatExposure: number;
  thermalFit: number;
}): {
  lead: number;
  backup: number;
  windows: NonNullable<DailyScenario["surface_windows"]>;
} {
  const { env, timing, species, thermalFit } = args;
  const trout = species === "trout";
  const windFit = (wind: number) =>
    1 - (trout ? ramp(5, 11, wind) : ramp(8, 15, wind));
  const hours = env.freshwater_timing_hours ?? [];
  if (!timing.daylight_available || hours.length === 0) {
    // Daily averages alone do not establish that calm and low light overlap.
    const backup = args.fallbackWind == null || timing.storm ? 0 : Math.min(
      thermalFit,
      0.43 * windFit(args.fallbackWind) *
        (0.62 + 0.38 * ramp(35, 82, args.fallbackCloud)),
    );
    return { lead: 0, backup, windows: {} };
  }

  const byMinute = new Map(hours.map((hour) => [hour.minute, hour]));
  const sunrise = solarMinute(env.sunrise_local);
  const sunset = solarMinute(env.sunset_local);
  const distance = (a: number, b: number) =>
    Math.min(Math.abs(a - b), 1440 - Math.abs(a - b));
  const windows: { lead?: Window; backup?: Window } = {};
  let lead = 0;
  let backup = 0;

  // Shared timing slots already exclude thunder, dangerous gusts, adjacent
  // storm hours, and unusable forecast gaps.
  for (const slot of timing.slots) {
    const hour = byMinute.get(Math.floor(slot.start / 60) * 60);
    const wind = hour?.windMph ?? hour?.gustMph;
    if (!hour || wind == null || !Number.isFinite(wind)) continue;
    const middle = (slot.start + slot.end) / 2;
    const nearHorizon = sunrise == null || sunset == null ? 0 : 1 - ramp(
      28,
      140,
      Math.min(distance(middle, sunrise), distance(middle, sunset)),
    );
    const cloud = hour.cloudPct == null ? 0 : ramp(38, 84, hour.cloudPct);
    const light = Math.max(nearHorizon, cloud);
    const gust = hour.gustMph ?? wind;
    const gustFit = 1 - (trout ? ramp(10, 18, gust) : ramp(15, 25, gust));
    const departure = hour.airTempF == null || args.today == null
      ? 0
      : hour.airTempF - args.today;
    const localThermal = Math.min(
      thermalFit,
      1 - 0.65 * args.coldExposure * ramp(0, 9, -departure),
      1 - 0.65 * args.heatExposure * ramp(0, 10, departure),
    );
    const duration = ramp(20, 52, slot.end - slot.start);
    const backupFit = Math.min(
      windFit(wind),
      gustFit,
      localThermal,
      0.43 + 0.57 * light,
    ) * duration;
    const hasThermalEvidence = hour.airTempF != null || args.today != null;
    const leadFit = hasThermalEvidence
      ? Math.min(
        backupFit,
        1 - (trout ? ramp(3, 8, wind) : ramp(5, 11, wind)),
        ramp(0.31, 0.80, light),
        ramp(0.35, 0.87, localThermal),
      ) * duration
      : 0;
    if (backupFit > backup) {
      backup = backupFit;
      windows.backup = slot;
    }
    if (leadFit > lead) {
      lead = leadFit;
      windows.lead = slot;
    }
  }
  return { lead, backup, windows };
}
