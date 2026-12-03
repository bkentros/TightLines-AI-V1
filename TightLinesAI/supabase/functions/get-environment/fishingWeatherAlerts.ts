import type { FishingWeatherAlert } from "../_shared/howFishingEngine/timing/freshwaterWindows.ts";

const FISHING_HAZARDS =
  /^(?:Tornado|Severe Thunderstorm|Flash Flood|Flood|Special Marine|High Wind|Gale|Storm|Hurricane|Tropical Storm|Snow Squall|Blizzard|Ice Storm) Warning$|^(?:Wind Advisory|Small Craft Advisory)$/;

export function parseFishingWeatherAlerts(
  payload: unknown,
): FishingWeatherAlert[] | null {
  const features = (payload as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return null;
  return features.flatMap((feature) => {
    const properties = feature?.properties;
    const event = properties?.event;
    const start = properties?.onset ?? properties?.effective;
    const end = properties?.ends ?? properties?.expires;
    if (
      properties?.status !== "Actual" ||
      typeof event !== "string" || !FISHING_HAZARDS.test(event) ||
      typeof start !== "string" || typeof end !== "string" ||
      !Number.isFinite(Date.parse(start)) ||
      !Number.isFinite(Date.parse(end)) || Date.parse(end) <= Date.parse(start)
    ) return [];
    return [{ event, start, end }];
  });
}

export async function fetchFishingWeatherAlerts(lat: number, lon: number) {
  const url = new URL("https://api.weather.gov/alerts/active");
  url.searchParams.set("point", `${lat.toFixed(4)},${lon.toFixed(4)}`);
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "FinFindr weather alerts",
        Accept: "application/geo+json",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    return parseFishingWeatherAlerts(await response.json());
  } catch {
    return null;
  }
}
