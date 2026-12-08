# River Run Activity simplification audit

**Decision on Dec 8, 2026.** Test a **Favorable light** read on Betsie’s fall reports. Keep measured water constraints on gauged fall reports. In winter, use measured water temperature for the day’s responsiveness context and show the available daylight windows. The winter light-only ranking needs a better basis before it can identify a useful best window.

## Fall

The replay compared the current engine with a light-only candidate on the same local dates. Betsie supplied three weather-based fall reports. Pere Marquette supplied three gauged comparisons. The gauged comparison column requires complete flow and measured temperature inputs. A current-model clear edge means a margin of at least five Activity points over the next slot.

| Report | Dates tested | Complete baseline dates | Current clear edge | Light clear edge on paired dates | Paired water caution days with a light edge |
| --- | ---: | ---: | ---: | ---: | ---: |
| Betsie Chinook | 495 | 495 | 196 | 333 | — |
| Betsie Coho | 645 | 645 | 220 | 385 | — |
| Betsie Steelhead | 565 | 565 | 209 | 319 | — |
| Pere Marquette Chinook | 520 | 486 | 138 | 336 | 13 of 14 |
| Pere Marquette Coho | 645 | 591 | 106 | 350 | 19 of 22 |
| Pere Marquette Steelhead | 565 | 532 | 44 | 305 | 6 of 7 |

- **Betsie.** The candidate found an edge on 1,037 of 1,705 report dates and returned **No clear edge** on 668. It found an edge on 236 of 412 clear dates, 470 of 783 overcast dates, and 286 of 478 wet dates. In the last season it found an edge on 216 of 341 report dates. Across the 376 dates where both versions declared a clear preference, they picked the same window 182 times.
- **Daylight.** The current Betsie scorer gave a clear edge to a slot with fewer than two usable daylight hours on 277 dates. The candidate did this zero times. A four-hour card can still span sunrise or sunset, so the basis of the read should explicitly say daylight.
- **Gauged comparison.** The candidate picked a light window on 38 of 43 paired run-dates with a measured warm-water or blown-out-flow caution. On Aug 29, 2021, it picked 5–9 p.m. for Pere Marquette Chinook while the measured water was 68°F and current Activity was 29. Measured conditions should remain available to constrain any gauged Activity recommendation.

## Winter

The replay kept the existing daylight segments and removed temperature on the same measured Steelhead dates. The measured candidate used the current species temperature curve and a cold-water guard. For missing or stale temperature, the candidate produced light context with Limited confidence.

| Report | Dates | Measured temperature | Light edge with temperature withheld or unavailable | Edge suppressed by measured water below 35°F |
| --- | ---: | ---: | ---: | ---: |
| Betsie Steelhead | 365 | 0 | 230 | — |
| Pere Marquette Steelhead | 340 | 327 | 215 | 76 |
| Milwaukee Steelhead | 375 | 150 | 308 | 112 |
| Milwaukee Brown Trout | 220 | 0 | 200 | — |

- With temperature masked, 188 cold measured Steelhead dates still offered a light edge. For example, on Jan 15, 2022, Pere Marquette water was 33.3°F and the candidate’s light edge was 9 a.m.–noon. The measured rule suppressed the Activity recommendation.
- The winter rule chose the earliest eligible daylight window for 937 of 953 light recommendations. That included 227 of 230 for Betsie Steelhead and 199 of 200 for Milwaukee Brown Trout. This is too one-sided for a broadly useful ranked winter Activity read. Milwaukee’s Brown Trout corridor has a weather-only configuration, so its measured-temperature version still needs a representative source before field evaluation.
- Temperature readings were daily values. They support a day-level thermal caution. Evidence for which winter hour should win would require representative intra-day water and angler observations.

## Reproduction and acceptance

The audit covered 4,735 run-dates over five fall and winter cycles starting in 2021–2025. Different species can share a calendar date. The two engines saw identical weather per run-date. The current engine retained its configured season and source scope. It was compared with 574 saved review examples, of which 547 reproduced the exact daily score and all reproduced within one point. The historical weather is reanalysis. The replay checks model behavior, and contains no labeled catch or effort outcomes.

The candidate uses median modeled solar irradiance across each slot’s daylight hours. Clouds are already reflected in that irradiance. It requires two usable daylight observations for a slot to compete, a 20 W/m² separation from the next slot, and a stable winner after increasing the leading slot’s irradiance and decreasing its competitors. The shift is the greater of 20 W/m² or 10% of available reference irradiance. The archive returned actual irradiance and cloud cover with no clear-sky values for these requests, so the check used actual irradiance for the percentage. The sensitivity scenario is a product test. It has no calibrated forecast-error interpretation.

The replay checks daylight eligibility, weather coverage, close-window abstention, sensitivity, precipitation independence, missing and stale water temperature, and the cold-water limit. The [audit script](../../scripts/river-run-activity-simplification-audit.ts) can fetch inputs into a temporary file and replay them into paired JSON. The inputs came from [Open-Meteo historical weather](https://open-meteo.com/en/docs/historical-weather-api), [USGS Water Data](https://api.waterdata.usgs.gov/), and the configured [Monitor My Watershed](https://monitormywatershed.org/) recorders.

```sh
deno run --no-config --no-lock \
  --allow-net=archive-api.open-meteo.com,api.waterdata.usgs.gov,monitormywatershed.org,waterservices.usgs.gov \
  --allow-write=/tmp/river-run-activity-inputs.json \
  scripts/river-run-activity-simplification-audit.ts fetch /tmp/river-run-activity-inputs.json

deno run --no-config --no-lock \
  --allow-read=/tmp/river-run-activity-inputs.json \
  scripts/river-run-activity-simplification-audit.ts replay /tmp/river-run-activity-inputs.json
```
