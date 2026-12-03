# Today’s Bite seasonal window audit

This pass uses the weather-only model at `bite_conditions_2026_12_v1` as its baseline. The source patch captures the baseline runtime, which includes workspace changes on top of `0c540927`. The first timing-only run preserved all 10,950 daily scores. The combined candidate adds cold-sensitive cloud scoring and replaces the old categorical timing bonus with a small continuous daily weather contribution.

## Timing logic

Recent air temperature, the daily high and overnight low, and regional temperature anchors determine how much warmth, heat relief and light contribute to each local daylight hour. Monthly anchors interpolate around midmonth with a cubic taper. The warmth signal uses several hours of air temperatures and estimated solar exposure. In persistent hard cold, confidence in hourly weather differences fades. Mild, consistently overcast conditions can give an indistinct window. Sustained heat raises the value of genuinely cooler hours, including afternoons when a front supplies relief.

The daily cloud contribution loses up to 55% of its magnitude in sustained cold. This applies to both overcast bonuses and bright-sky penalties. Existing weights remain in place. Timing and daily scoring use public weather, with regional priors used to guide the weighting. The lunar, tide, and report-access paths lie outside the changes in this pass.

The timing rules are informed by field evidence of reduced activity and dampened daily activity patterns in winter largemouth, seasonal habitat shifts in river smallmouth, and differences in the depth and thermal habitat used by Northern Pike. The thermal input remains air and the freshwater outlook remains a general forecast across species. The audit measures model behavior without claiming a calibrated catch rate or species-specific field accuracy. [Winter largemouth biologging](https://doi.org/10.1139/cjfas-2024-0254) · [River smallmouth habitat](https://pubs.usgs.gov/publication/70215155) · [Northern Pike field study](https://doi.org/10.1080/00028487.2013.822422)

## Regional and seasonal stress test

The controlled matrix covers **18 configured regions × 365 dates × 8 weather profiles × 2 freshwater contexts**, including the December-to-January seam and **672** cases with daylight crossing local midnight. Each of the 105,120 cases checks a one-day calendar change with identical weather and a small weather change holding the date fixed. The weather perturbation raises temperatures by 0.1°F and cloud cover by 0.2 percentage points.

- In cases where both variants recommended a window, **zero** date or weather perturbations moved the recommendation to an entirely disjoint period. The largest hourly quality changes were 0.0554 for the date probe and 0.0104 for the small weather probe. Quality is the internal hourly ranking value.
- The matrix found **zero** invalid or overlapping recommendations and **zero** overlaps with injected blocked periods. In the archived-weather replay, both the baseline and candidate excluded the storm hour in all **720** injected thunderstorm cases.
- Of 3,020 archived cases classified as cold using the candidate weather exposure, warmth-led recommendations rose from **628 to 1,661**. Light-only recommendations fell from **1,412 to 5**. No clear window rose from 980 to 1,296. This reflects more restraint where the weather lacks a meaningful edge.

## Annual score replay

The full replay uses the same 2025 public reanalysis for 15 locations. The table shows 0–10 app scores and monthly Prime counts. [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api)

| Month | Reports | Mean before → after | Median before → after | Prime before → after |
|---|---:|---:|---:|---:|
| 01 | 930 | 5.14 → 5.06 | 4.8 → 4.8 | 7 → 7 |
| 02 | 840 | 5.41 → 5.33 | 5.2 → 5.1 | 28 → 22 |
| 03 | 930 | 5.72 → 5.66 | 5.8 → 5.7 | 32 → 27 |
| 04 | 900 | 5.66 → 5.61 | 5.8 → 5.7 | 28 → 25 |
| 05 | 930 | 5.44 → 5.40 | 5.5 → 5.5 | 5 → 5 |
| 06 | 900 | 5.75 → 5.74 | 5.9 → 5.9 | 16 → 14 |
| 07 | 930 | 6.07 → 6.05 | 6.1 → 6.1 | 22 → 22 |
| 08 | 930 | 6.08 → 6.07 | 6.2 → 6.2 | 24 → 19 |
| 09 | 900 | 6.11 → 6.09 | 6.3 → 6.3 | 18 → 17 |
| 10 | 930 | 5.90 → 5.87 | 6.1 → 6.1 | 6 → 6 |
| 11 | 900 | 5.80 → 5.75 | 5.9 → 5.8 | 20 → 18 |
| 12 | 930 | 5.46 → 5.37 | 5.2 → 5.1 | 36 → 35 |

The overall mean was **5.71 → 5.67**. The 95th-percentile absolute change was **0.2 points** and the largest change was **0.7 points**, on the Alaska lake case of February 21 (9.7 → 9.0). Prime cases went from **242 to 217**. Both freshwater contexts reached 10.0 in the replay. There were seven 9.8–10.0 cases and six 0.0–0.2 cases, compared with six and five under the baseline. The controlled endpoint tests also exercise the low tail for lakes, which reached 1.0 in the archive.

The report and score-only paths agreed for all 10,950 inputs. Dedicated fixtures exercise the six-day calendar across daylight saving and the Home score range. Daily Picks changed selections in **10 of 768** eligible sets, with equal coverage for the two versions. The verification suite passed **611** engine and integration tests, five client tests, the free-tier contract smoke test, app and edge type checks, and an iOS bundle export.

## Reproduce

From the repository root, reconstruct the baseline in a temporary directory. Then run both audits from `TightLinesAI`.

```sh
mkdir -p /tmp/finfindr-bite-v1
git archive 0c540927 TightLinesAI/supabase/functions/_shared | tar -x -C /tmp/finfindr-bite-v1
gzip -dc TightLinesAI/docs/audits/todays-bite-seasonal-windows/baseline-engine.patch.gz | (cd /tmp/finfindr-bite-v1 && git apply)
cd TightLinesAI
deno run --no-lock --cached-only scripts/audit/check-todays-bite-seasonal-timing.ts
deno run --no-lock --cached-only --allow-read \
  scripts/audit/replay-todays-bite-weather-refinement.ts \
  /tmp/finfindr-bite-v1/TightLinesAI/supabase/functions/_shared \
  docs/audits/todays-bite-weather-refinement/weather-2025.json.gz --continuous-timing
```

[Annual results and timing reasons](./annual-comparison.json) · [Controlled regional matrix](./seasonal-matrix.json)
