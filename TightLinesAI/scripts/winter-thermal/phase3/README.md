# Winter open-water release audit

The forecast strip, Today's Bite report and daily Tackle Box picks use the same
winter evidence. This release retains the Phase 2 calibration. The seasonal
influence fades in November and April. Freshwater only, in seven regions.
It leaves the raw weather cache intact because the server recalculates scores
on read. It refreshes server-side winter pick sets under the existing user
session, retaining the refresh allowance, response tags and local expiry.
Device caches can keep the old result until normal expiration.

## Validation

| December–February sample | Reports | Mean before → after | Good or better | Prime |
|---|---:|---:|---:|---:|
| Original archive | 3,258 | 5.26 → 4.71 | 628 → 151 | 39 → 4 |
| Original winter highs ≤32°F | 1,268 | 4.44 → 4.17 | 16 → 0 | 2 → 0 |
| Independent winter | 720 | 4.89 → 4.45 | 90 → 7 | 7 → 0 |
| Independent lakes | 360 | 4.94 → 4.43 | 54 → 2 | 5 → 0 |
| Independent rivers | 360 | 4.84 → 4.48 | 36 → 5 | 2 → 0 |

The original November–April replay includes 4,896 report comparisons.
All 13,328 Tackle Box requests produced four distinct picks. Of those, 816
previously failed and 965 existing sets changed. The second pass without
elevation uses the same dates. It also returned 13,328 complete sets.
The held-out replay produced 2,520 sets, of which 96 changed. Monthly alpine
bass entries span all 12 months so interpolation can use both adjacent anchors.
State and water-type restrictions remain in effect. Selecting bass does not
establish local presence.

The [Open-Meteo archive](https://archive-api.open-meteo.com/v1/archive) supplied
the four independent locations in replay.ts for December 2025 through February
2026, with 14 preceding days. Temperatures are Fahrenheit, wind mph and
precipitation inches. Archived weather is more complete than many forecasts.
The [Croton archive](../../../docs/audits/river-run-muskegon-winter-steelhead-activity-review-100.csv)
overlaps 22 river dates. Water was 32.9–35.6°F. Mean score fell from 5.0 to 4.6
and Good days fell from three to zero. No River Run scores enter this comparison.

These results show a conservative winter model. They cannot establish catch
accuracy without location-matched catch and effort data. No weather-only winter
river reached Prime. Revisit that threshold when independent catch data exists.
The server builds history directly from the forecast arrays. The location
request lacks verified reach identity, so production uses weather only.
Station logic is exercised with controlled inputs. No client packet or
nearby gauge is accepted as proof of water identity or ice conditions.

## Reproduction and rollback

Run from TightLinesAI with the baseline commit and cached Deno dependencies.

```sh
bash scripts/winter-thermal/phase3/audit.sh
deno test --node-modules-dir=none --no-lock --cached-only --allow-env --allow-read \
  supabase/functions/_shared/{howFishingEngine,recommenderEngine} \
  supabase/functions/{recommender,forecast-scores,how-fishing} \
  scripts/winter-thermal/phase3/checks.ts
npm run qa:free-tier-today-bite-contract
npm run smoke:recommender-cache
```

Use commit 25473115 to reproduce the original Phase 1 and 2 experiments.
Their import maps assume the pre-release engine. The Phase 3 replay
extracts that engine into a temporary directory for comparisons.

Rollback uses the three pre-release entry points and their shared files
from 25473115, with JWT verification enabled. Redeploy only how-fishing,
forecast-scores and recommender together. Recheck signed-in lake and river
score parity, day six, saved picks and free-tier access. No schema changes.
Stored responses may persist until midnight.
