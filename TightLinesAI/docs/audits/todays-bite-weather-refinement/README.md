# Today’s Bite weather refinement audit

The replay compares the starting checkout at `0c540927` with the refined freshwater model. It covers 365 days of 2025 at 15 U.S. locations, including Alaska and Hawaii, for 10,950 lake/pond and river reports. Fourteen days of December 2024 supply the initial weather history. The recorded inputs are public weather reanalysis. Fishing outcomes, water observations, and user inputs are outside this audit.

The archive contains the named locations, original provider URLs, and hourly and daily weather. The same locations, dates, and weather drive both versions. The archived reanalysis provides weather conditions for comparisons of model behavior and score sensitivity. Live forecast accuracy and fish catches require different evidence.

`weather-2025.json.gz` SHA-256 is `8e6d36796e08bb5c1a330aff3d2adbe4d16c7841369c4dee1fbf3d02174cf18e`.

## Score comparison for all months

Scores are shown on the 0–10 app scale. Quartiles describe the middle half of cases.

| Month | Reports | Mean before → after | Median before → after | Quartiles before → after | Prime count before → after | Range before → after |
|---|---:|---:|---:|---|---:|---|
| 01 | 930 | 5.02 → 5.14 | 4.8 → 4.8 | 4.3–5.9 → 4.4–6.0 | 5 → 7 | 2.3–9.5 → 2.0–9.4 |
| 02 | 840 | 5.32 → 5.41 | 5.1 → 5.2 | 4.3–6.5 → 4.4–6.4 | 33 → 28 | 1.6–9.7 → 0.2–9.9 |
| 03 | 930 | 5.63 → 5.72 | 5.6 → 5.8 | 4.6–6.6 → 4.7–6.7 | 35 → 32 | 1.8–9.8 → 0.5–9.7 |
| 04 | 900 | 5.61 → 5.66 | 5.7 → 5.8 | 4.6–6.7 → 4.7–6.7 | 30 → 28 | 1.7–9.8 → 0.2–9.6 |
| 05 | 930 | 5.46 → 5.44 | 5.6 → 5.5 | 4.6–6.5 → 4.5–6.4 | 5 → 5 | 1.4–9.3 → 0.0–8.5 |
| 06 | 900 | 5.77 → 5.75 | 6.0 → 5.9 | 5.0–6.6 → 5.0–6.6 | 22 → 16 | 2.5–9.7 → 1.5–9.3 |
| 07 | 930 | 6.10 → 6.07 | 6.2 → 6.1 | 5.3–6.8 → 5.3–6.8 | 30 → 22 | 2.9–9.8 → 2.7–10.0 |
| 08 | 930 | 6.11 → 6.08 | 6.3 → 6.2 | 5.4–6.7 → 5.5–6.6 | 28 → 24 | 2.4–9.8 → 2.3–9.6 |
| 09 | 900 | 6.15 → 6.11 | 6.3 → 6.3 | 5.6–6.8 → 5.5–6.7 | 22 → 18 | 2.2–9.8 → 1.9–9.6 |
| 10 | 930 | 5.87 → 5.90 | 6.2 → 6.1 | 5.1–6.7 → 5.1–6.6 | 9 → 6 | 2.7–9.1 → 1.8–8.2 |
| 11 | 900 | 5.74 → 5.80 | 5.7 → 5.9 | 4.8–6.7 → 5.0–6.6 | 26 → 20 | 2.8–9.7 → 3.0–10.0 |
| 12 | 930 | 5.32 → 5.46 | 5.1 → 5.2 | 4.3–6.4 → 4.4–6.5 | 39 → 36 | 1.7–9.7 → 0.4–10.0 |

The overall mean moved from **5.68 to 5.71** and the median from **5.8 to 5.9**. **10,862 of 10,950 reports (99.2%)** stayed within 1.0 point, with a 0.7-point 95th-percentile absolute change. The largest change in any monthly mean was 0.132 points. See the JSON for all five band frequencies by month, context and location, along with the 30 biggest changes.

| Rating band | Before | After |
|---|---:|---:|
| Tough | 626 | 278 |
| Poor | 2,703 | 2,912 |
| Fair | 4,213 | 4,401 |
| Good | 3,124 | 3,117 |
| Prime | 284 | 242 |

Prime went from 284 to 242 cases. There were six ratings of 9.8–10.0 and five of 0.0–0.2 after tuning. Lake/pond and river both reached 10.0 in the weather replay. The strongest low-end lake case in the archive reached 1.0, and the strongest low-end river case reached 0.0. Controlled weather fixtures separately exercised both tails for both contexts. These counts describe this weather sample.

## Stability, timing, and cross-feature checks

| Check | Cases | Before | After |
|---|---:|---:|---:|
| Largest score swing from a ±0.1 mb change at the pressure series endpoint | 720 | 1.4 points | 0.4 points |
| Largest score swing from a ±0.1°F change in same-day mean air temperature | 720 | 0.5 points | 0.4 points |
| Largest score swing across a month boundary with identical weather | 360 | 0.7 points | 0.2 points |
| Report highlighted an injected 6 a.m. or 6 p.m. thunderstorm hour | 720 | 440 | 0 |

The storm check injects a thunderstorm code into real weather profiles. The frozen provider capture itself contained zero hours coded as thunderstorms. Dedicated tests cover forecast gaps, gusts, active-warning intervals, passed windows, and local time across daylight saving.

All 10,950 full-report scores agreed with the score-only path. A seven-day fixture verifies each offset across the March daylight-saving change. The mobile checks cover the shared Home average, endpoint display, and cache revision. For a representative Daily Picks sample, both versions supported the same inputs and 39 of 768 eligible sets changed picks. The integration suite also passed retained sessions and refresh behavior.

## Largest changes reviewed

- **Okeechobee lake, January 18, 7.0 → 9.2.** The baseline applied an abrupt air-warming penalty near its threshold. The tapered thermal score, moderate wind and overcast supported the higher rating. This was the largest per-case shift in the replay.
- **South Dakota lake, April 27, 3.5 → 5.4.** Abrupt air warming and a volatile barometer had stacked strong penalties in the baseline. The revised engine tapered both while keeping rain as a limiting factor.
- **South Dakota river, May 16, 1.7 → 0.0.** Severe combined cold, wind and heavy precipitation reached the low tail on the expanded scale.

## Reproduce

From the repository root, extract the baseline shared code to a temporary directory. From `TightLinesAI`, run the replay against that copy.

```sh
mkdir -p /tmp/finfindr-bite-baseline
git archive 0c540927 TightLinesAI/supabase/functions/_shared | tar -x -C /tmp/finfindr-bite-baseline
cd TightLinesAI
deno run --no-lock --cached-only --allow-read \
  scripts/audit/replay-todays-bite-weather-refinement.ts \
  /tmp/finfindr-bite-baseline/TightLinesAI/supabase/functions/_shared \
  docs/audits/todays-bite-weather-refinement/weather-2025.json.gz
```

[Detailed score results](./annual-comparison.json) · [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) · [NWS API documentation](https://www.weather.gov/documentation/services-web-api)
