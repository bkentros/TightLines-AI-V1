# Today’s Bite winter scoring audit

December 27, 2026 • FinFindr 1.19 • engine at `afe9d01a`

**The model can overstate the value of a winter warm-up, particularly on lakes.** The strongest evidence concerns how quickly favorable air temperatures unlock the top of the scoring scale. The replay cannot establish catch rates, water temperature or ice cover. Keep the current scores in production until a replacement is tested.

## What a user sees

In Traverse City, Michigan, the model moved from Fair to nearly perfect during the first two warmer days in this example. The last column removes only a positive temperature contribution before recomputing all scoring curves and ceilings. The diagnostic estimates sensitivity to the temperature bonus. It would be too aggressive as a replacement.

| February 2024 | High/low midpoint °F | Lake | River | Lake without positive temperature credit |
|---|---:|---:|---:|---:|
| 5 | 30.7 | 5.8 | 6.0 | 5.8 |
| 6 | 36.9 | 7.9 | 7.7 | 6.3 |
| 7 | 40.4 | 9.8 | 9.0 | 6.8 |
| 8 | 46.4 | 6.9 | 6.9 | 5.7 |

On February 7, temperature supplied 60.92 of 94.82 positive weighted units on the lake. Pressure supplied 10.86, wind 13.85, light 7.88 and precipitation 1.31. The initial score was about 7.96/10. Agreement across drivers, timing and upper-range adjustments took it to 9.8. On February 8 the temperature contribution increased to 65.42, but pressure swung from +10.86 to −17.66. The lake score fell to 6.9. A temperature-only rule would miss this reversal.

In Anchorage on February 16, 2025 the lake scored **8.4 Prime** with a high of 31.1°F. Every high in the preceding seven days was at or below 29.5°F. The engine labeled the air temperature optimal and the data reliability high. Removing the positive temperature contribution brought the score to 6.4. High reliability here reflects input coverage. Neither score establishes that the water is open.

## Two winters across nine locations

Each site has 181 days per context across December through February 2023–24 and 2024–25. Good or better starts at 6.5 and includes Prime at 8.0 or higher. A location represents a weather input for two generic freshwater contexts. No named lake, river or target species was evaluated.

| Location | Lake mean | Lake Good+ | Lake Prime | River mean | River Good+ | River Prime |
|---|---:|---:|---:|---:|---:|---:|
| Traverse City | 5.55 | 46 | 7 | 5.35 | 31 | 4 |
| Duluth | 5.08 | 32 | 1 | 5.08 | 27 | 0 |
| Burlington | 4.79 | 15 | 0 | 4.56 | 5 | 0 |
| Des Moines | 5.63 | 61 | 9 | 5.54 | 52 | 6 |
| Boulder | 5.39 | 45 | 0 | 5.55 | 50 | 1 |
| Spokane | 5.87 | 57 | 1 | 5.81 | 37 | 0 |
| Anchorage | 5.54 | 50 | 5 | 5.31 | 39 | 0 |
| Dillon | 4.54 | 5 | 0 | 4.66 | 4 | 0 |
| Lincoln | 5.23 | 39 | 4 | 5.23 | 33 | 1 |

Of 3,258 scores, 628 (19.3%) were Good or better, including 39 Prime (1.2%). The first winter had 35 Prime scores and the second had four. Pooling across regions hides the largest differences.

| Air temperature screen | Scores | Average | Good or better | Prime |
|---|---:|---:|---:|---:|
| Daily high at or below 32°F | 1,268 | 4.44 | 16 | 2 |
| Daily midpoint at or below 20°F | 992 | 4.32 | 0 | 0 |
| Daily midpoint at or below 32°F | 2,166 | 4.73 | 88 | 3 |
| Daily midpoint above 32°F | 1,092 | 6.32 | 540 | 36 |

These screens overlap. The midpoint groups form a separate split. In Traverse City, 76 of 128 scores above a 32°F midpoint reached Good or better, compared with one of 234 at or below 32°F. No Traverse City score reached Good on the 72 days the high stayed at or below freezing. Anchorage accounted for 14 of the 16 Good or better scores under that high-temperature screen.

## Why this happens

1. **The temperature tables include ice fishing assumptions.** In [tempBandsFreshwater.ts](../../supabase/functions/_shared/howFishingEngine/config/tempBandsFreshwater.ts), Great Lakes January uses 26–36°F as its favorable middle range. Alaska uses 18–28°F. The comments explicitly describe ice fishing. The engine interpolates continuously, so these values are anchors, not hard thresholds. The app promises open-water guidance.
2. **Freshwater temperature comes from air.** [normalizeTemperature.ts](../../supabase/functions/_shared/howFishingEngine/normalize/normalizeTemperature.ts) only selects measured water for coastal contexts. Substituting stable 37°F and 57°F water observations for all three measured water fields produced identical freshwater scores in every replay. Air history focuses on today and the preceding two days. There is no observation of ice cover or lake-specific response time in that calculation.
3. **Temperature has considerable leverage.** Lake base weights are 30% temperature, 20% pressure, 18% wind, 18% light and 14% precipitation. Rivers use 25%, 15%, 14%, 14% and 32% runoff respectively. Region, month and missing inputs change the weights. In a complete January 15 Great Lakes example, temperature had 32.7% of lake weight and 27.5% of river weight. A separate controlled test with stable air, 7 mph wind, 65% cloud, steady 1015 mb pressure and dry weather produced lake scores of 4.9, 6.4, 7.7 and 8.5 at 20, 32, 40 and 45°F respectively.
4. **The upper end amplifies agreement.** [scoreDay.ts](../../supabase/functions/_shared/howFishingEngine/score/scoreDay.ts) starts at 50 and divides positive net contributions by 3.2 or negative ones by 4. Further adjustments reward clean conditions and corroborating signals. Cold already reduces light and timing influence. The lake temperature-dominance safeguard fades when overall support is high. Rivers use precipitation-derived runoff rather than a reach-specific gauge. A dry interval can help even when actual flow is unknown.
5. **The same engine feeds multiple surfaces.** Forecast scores and detailed reports use the same analysis. Check both, plus summaries, timing, Tackle Box inputs and cached reports, when recalibrating. A label such as “optimal” can sound more confident than the numeric contribution warrants.

## Sensitivity and next steps

Removing all positive direct temperature credit left 78 Good or better scores and zero Prime scores. All 39 original Prime scores fell below 8.0. This isolates the effect of the contribution and its interactions with scoring curves. It cannot show how many favorable days were genuine. A blanket seasonal deduction risks suppressing productive open rivers and milder locations.

- First test a lake-only adjustment in parallel with the current score. Retain cold penalties. Reduce the positive air bonus after sustained cold and gradually restore it with persistent warmth or representative open-water evidence. Compare 3-, 7- and 14-day history. Do not infer ice conditions from air alone.
- Evaluate rivers separately using representative water temperature and flow where available. Keep cold-water fisheries in the test set. Leave coastal and warm-region scoring untouched. Check the regional mapping separately, including Des Moines, which currently resolves to Great Lakes.
- For uncertain winter cases, test copy that distinguishes favorable weather from confirmed water conditions. Keep the existing seasonal notice. Review high-scoring days against observed water conditions and fishing effort, including unsuccessful trips. Hold out entire locations and winters for validation. Compare Prime frequency, day-to-day jumps and ranking against catches per unit effort.
- Before release, verify forecast and report parity, missing-data fallback, month boundaries, score bands and recommendation behavior. Version affected caches and monitor before replacing the current scores.

## Replay inputs

The coordinates in this table are the requested weather points. For the second winter, October 18, 2024 through April 30, 2025 supplied the lead-in and shoulder months. For the first, November 17, 2023 through February 29, 2024 supplied the lead-in and winter.

| Site | Coordinates | Engine region |
|---|---|---|
| Traverse City, MI | 44.76, −85.62 | Great Lakes / Upper Midwest |
| Duluth, MN | 46.78, −92.10 | Great Lakes / Upper Midwest |
| Burlington, VT | 44.48, −73.21 | Northeast |
| Des Moines, IA | 41.59, −93.62 | Great Lakes / Upper Midwest |
| Boulder, CO | 40.01, −105.27 | Mountain West |
| Spokane, WA | 47.66, −117.43 | Inland Northwest |
| Anchorage, AK | 61.22, −149.90 | Alaska |
| Dillon, CO | 39.62, −106.05 | Mountain Alpine |
| Lincoln, NE | 40.81, −96.70 | Midwest Interior |

For each location and day, build the calendar request with [buildSharedEngineRequestFromEnvData](../../supabase/functions/_shared/howFishingEngine/request/buildFromEnvData.ts). Pass each freshwater context into [analyzeSharedConditions](../../supabase/functions/_shared/howFishingEngine/analyzeSharedConditions.ts). For the sensitivity test, hold the other normalized factors and timing inputs fixed and run scoreDay again with the temperature final_score capped at zero. For the measured water test, rerun the full analysis with measured_water_temp_f and its 24- and 72-hour values set first to 37 and then 57.

## Method and limits

Weather came from the [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api). The analysis used the local engine with calendar-day mode, 14 prior days, local noon pressure history, hourly air, wind, clouds and precipitation, daily highs, lows, precipitation, sunrise and sunset, and archive elevation converted to feet. The archive supplies reconstructed weather rather than the forecasts users actually received. No live records were changed. Missing storm codes, gusts and forecast probabilities, location approximations, elevation availability and daylight-saving transitions can affect individual scores. The alpine case explicitly used elevation, which may be absent in live snapshots.

The larger replay included November 2024 through April 2025 and December 2023 through February 2024, totaling 4,896 scores. All tables above use only the two complete December–February windows. Sites and dates are correlated, so frequencies describe this sample only. Scores have no direct interpretation as catch probabilities.
