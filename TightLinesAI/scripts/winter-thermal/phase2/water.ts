import type { SharedEngineRequest } from "../../../supabase/functions/_shared/howFishingEngine/contracts/input.ts";

// Supplied by a trusted, offline station-to-water crosswalk. Never interpret a
// nearby station, unscoped CO-OPS value or user-provided ID as a match.
export type Binding = {
  waterId: string;
  station: string;
  latitude: number;
  longitude: number;
  maxDistanceKm: number;
  kind: "freshwater_lake_pond" | "freshwater_river";
  provider: "USGS" | "NOAA_NDBC" | "MONITOR_MY_WATERSHED";
  // An audited seasonal range, in cfs, for this reach alone.
  flowRange?: readonly [number, number];
};
export type Reading = {
  station: string;
  provider: Binding["provider"];
  observedAt: string;
  quality: "approved" | "provisional" | "rejected";
  tempF?: number;
  flowCfs?: number;
};
export type Packet = {
  targetId: string;
  binding: Binding;
  asOf: string;
  readings: Reading[];
};
export type Request = SharedEngineRequest & {
  environment: SharedEngineRequest["environment"] & {
    priorMidpoints?: readonly (number | null)[];
    winterWater?: Packet;
  };
};
const hour = 3600000;
function instant(value: string) {
  return typeof value === "string" && /(Z|[+-]\d{2}:\d{2})$/.test(value)
    ? Date.parse(value)
    : NaN;
}
export function evidence(req: Request) {
  const p = req.environment.winterWater;
  if (!p?.binding || !Array.isArray(p.readings)) return null;
  const { binding: b } = p, now = instant(p.asOf);
  if (
    !Number.isFinite(now) || !b.station || !b.waterId ||
    b.waterId !== p.targetId || b.kind !== req.context ||
    !["USGS", "NOAA_NDBC", "MONITOR_MY_WATERSHED"].includes(b.provider) ||
    (b.provider === "NOAA_NDBC" && b.kind !== "freshwater_lake_pond")
  ) return null;
  // Distance only vetoes a known match. Proximity alone never creates one.
  const rad = Math.PI / 180;
  const a = Math.sin((req.latitude - b.latitude) * rad / 2) ** 2 +
    Math.cos(req.latitude * rad) * Math.cos(b.latitude * rad) *
      Math.sin((req.longitude - b.longitude) * rad / 2) ** 2;
  const distance = 12742 * Math.asin(Math.sqrt(a));
  if (
    !Number.isFinite(distance) ||
    !(b.maxDistanceKm > 0 && b.maxDistanceKm <= 10) ||
    distance > b.maxDistanceKm
  ) return null;
  // Explicit issue time, never system time. A reading from today cannot carry
  // forward to a later forecast day.
  try {
    if (
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: req.local_timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now) !== req.local_date
    ) return null;
  } catch {
    return null;
  }
  const obs = p.readings.filter((r) =>
    r && r.station === b.station && r.provider === b.provider &&
    r.quality === "approved" && instant(r.observedAt) <= now &&
    now - instant(r.observedAt) <= 78 * hour
  )
    .sort((x, y) => instant(y.observedAt) - instant(x.observedAt));
  function pair(field: "tempF" | "flowCfs") {
    const valid = obs.filter((r) => {
      const v = r[field];
      return v != null && Number.isFinite(v) &&
        (field === "tempF" ? v >= 32 && v <= 85 : v > 0 && v <= 1e7);
    });
    const latest = valid[0];
    if (!latest || now - instant(latest.observedAt) > 6 * hour) return null;
    const value = latest[field]!;
    if (
      valid.some((r) =>
        instant(r.observedAt) === instant(latest.observedAt) &&
        r[field] !== value
      )
    ) return null;
    const lag = (r: Reading) =>
      Math.abs(
        (instant(latest.observedAt) - instant(r.observedAt)) / hour - 24,
      );
    const prior =
      valid.filter((r) => lag(r) <= 3).sort((x, y) => lag(x) - lag(y))[0];
    if (
      prior &&
      valid.some((r) =>
        instant(r.observedAt) === instant(prior.observedAt) &&
        r[field] !== prior[field]
      )
    ) return null;
    const nearby = valid.find((r) =>
      instant(r.observedAt) < instant(latest.observedAt)
    );
    if (
      field === "tempF" && nearby &&
      Math.abs(value - nearby[field]!) >
        Math.max(
          1,
          3 * (instant(latest.observedAt) - instant(nearby.observedAt)) / hour,
        )
    ) return null;
    return { value, prior: prior?.[field], time: latest.observedAt };
  }
  const water = pair("tempF");
  const flow = b.kind === "freshwater_river" && b.provider === "USGS"
    ? pair("flowCfs")
    : null;
  if (!water && !flow) return null;
  const range = b.flowRange;
  const change = flow?.prior ? flow.value / flow.prior - 1 : null;
  const rated = flow && range && range[0] > 0 && range[1] > range[0] &&
    Number.isFinite(range[1]);
  const disrupted = !!(flow &&
    ((rated && flow.value > range[1]) || (change != null && change > .3)));
  const low = !!(rated && flow.value < range[0]);
  const stable = !!(rated && !disrupted && !low && change != null &&
    Math.abs(change) <= .12);
  return { station: b.station, water, flow, change, disrupted, stable, low };
}

// Adapt a captured USGS OGC continuous response. Missing, estimated, ice-
// affected or unexplained qualifiers are deliberately excluded in this study.
export function usgsReadings(payload: unknown, station: string): Reading[] {
  const features = (payload as { features?: unknown[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const rows: Reading[] = [];
  for (const f of features) {
    const p = (f as { properties?: Record<string, unknown> } | null)
      ?.properties;
    if (
      !p || p.monitoring_location_id !== "USGS-" + station ||
      typeof p.time !== "string" ||
      !Number.isFinite(instant(p.time)) ||
      !["a", "approved"].includes(
        String(p.approval_status).trim().toLowerCase(),
      ) ||
      String(p.qualifier ?? "").trim()
    ) continue;
    const val = typeof p.value === "number"
      ? p.value
      : typeof p.value === "string" && p.value.trim()
      ? Number(p.value)
      : NaN;
    if (!Number.isFinite(val)) continue;
    const unit = String(p.unit_of_measure).trim().toLowerCase();
    const r: Reading = {
      provider: "USGS",
      station,
      observedAt: p.time,
      quality: "approved",
    };
    if (p.parameter_code === "00010" && ["degc", "degf"].includes(unit)) {
      r.tempF = unit === "degc" ? 32 + val * 1.8 : val;
    } else if (
      p.parameter_code === "00060" && ["ft3/s", "ft^3/s", "cfs"].includes(unit)
    ) r.flowCfs = val;
    else continue;
    rows.push(r);
  }
  return rows;
}
