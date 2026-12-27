import assert from 'node:assert/strict';
import { shouldShowOpenWaterNotice } from '../lib/openWaterNotice';
import { ENGINE_CONTEXTS } from '../supabase/functions/_shared/howFishingEngine/contracts/context';
import { CANONICAL_REGION_KEYS } from '../supabase/functions/_shared/howFishingEngine/contracts/region';

const included = [
  'alaska', 'great_lakes_upper_midwest', 'inland_northwest', 'midwest_interior',
  'mountain_alpine', 'mountain_west', 'northeast',
];
let checks = 0;
for (const regionKey of [...CANONICAL_REGION_KEYS, 'unknown']) {
  for (const context of [...ENGINE_CONTEXTS, 'unknown']) {
    for (let day = 0; day < 366; day++) {
      const localDate = new Date(Date.UTC(2028, 0, 1 + day)).toISOString().slice(0, 10);
      const expected = included.includes(regionKey) && context.startsWith('freshwater_')
        && (localDate <= '2028-04-30' || localDate >= '2028-11-01');
      assert.equal(shouldShowOpenWaterNotice({ regionKey, context, localDate }), expected,
        [regionKey, context, localDate].join(' '));
      checks++;
    }
  }
}
for (const localDate of ['', '2027-02-29', '2026-11-31', '2026-01-00', '2026-12-01T00:00:00Z']) {
  assert.equal(shouldShowOpenWaterNotice({
    regionKey: 'great_lakes_upper_midwest', context: 'freshwater_river', localDate,
  }), false);
}
console.log('Passed', checks, 'calendar checks and 5 invalid dates');
