import type { RegionKey } from '../supabase/functions/_shared/howFishingEngine/contracts/region';

const winterRegions = new Set<string>([
  'great_lakes_upper_midwest',
  'northeast',
  'midwest_interior',
  'mountain_west',
  'mountain_alpine',
  'inland_northwest',
  'alaska',
] satisfies RegionKey[]);

export type OpenWaterNoticeProps = {
  context: string;
  regionKey: string;
  localDate: string;
};

export function shouldShowOpenWaterNotice({ context, regionKey, localDate }: OpenWaterNoticeProps) {
  if (context !== 'freshwater_lake_pond' && context !== 'freshwater_river') return false;
  if (!winterRegions.has(regionKey) || !/^\d{4}-(11|12|0[1-4])-\d{2}$/.test(localDate)) return false;

  // Validate the report's calendar date without converting to the device's timezone.
  const date = new Date(localDate + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === localDate;
}
