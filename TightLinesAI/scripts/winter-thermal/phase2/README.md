# Phase 2 · Winter freshwater scoring and guidance

**Offline candidate for Today's Bite and Tackle Box.** [Three-way results](results.md)
compare the shipped scoring code, [Phase 1](../README.md) and Phase 2 on the same
weather. No production configuration points at this folder. The Deno import map
selects the experiment only for explicitly invoked local processes. No database,
live gauge request, app build, deployment or cache invalidation is involved.

## Findings

The candidate restored 20 Good-or-better river reports relative to Phase 1,
while 12 fewer lake reports qualified. On February 7 in Traverse City the lake
stayed at 6.2 and the river moved from 6.2 to 7.0. The stronger December 26
lake result held at 8.7. In 1,268 cases with a daily high at or below freezing,
none reached Good. These are model behavior checks. Air temperature does not
establish ice cover, fishing access or catch rates.

**The remaining concern is winter river sensitivity.** Four of 1,116 January
weather-only reports reached Good, and no winter river replay reached Prime.
A controlled river with steady discharge, 48°F water and multiple favorable
weather factors reached 8.5. A flow spike removed that rating. This shows
the path works. It does not establish how often it should occur in the field.
Use held-out rivers, catch effort and time-matched sensor histories in Phase 3.

## Model behavior

- The existing seven regions, November–April interpolation and day-relative
  history remain in force. The air estimate still needs a valid daily mean.
  Missing daily means retain the baseline. Protected contexts bypass the overlay.
- Lakes retain the longer heat history from Phase 1. River recovery gives 72%
  weight to the recent signal and 28% to the longer signal, bounded by today's
  air. A brief thaw alone receives less credit. Rain during a thaw can reduce
  the river outlook where there is no stable measured flow. This uses recent
  precipitation as a runoff proxy and makes no claim of measured snowpack.
- A matched measurement replaces part of the thermal factor, with a 48% weight
  for a single reading and 86% for a prior-day pair at full winter influence.
  Abrupt temperature changes, low discharge and high or sharply rising flow
  reduce support. Raw air readings remain identifiable in the original contract.
  None of these parameters has been calibrated against realized catches.
- After ordinary weather and coverage limits, Good needs two non-temperature
  factors contributing at least three weighted units each. Prime needs two
  contributing at least five and corroborating temperature evidence. For 9+
  at full winter influence the model requires three supporting factors, paired
  temperatures and, on rivers, measured steady in-range flow. The limits fade
  toward season edges. Existing model ceilings still apply.
- The forecast and report share the score path. Timing and Tackle Box share
  cold exposure, reduced warmth and flow pressure. The model preserves the
  original wind, lightning, daylight, missing-hour and surface gates.
  The presentation adapter updates summaries, tips, factor explanations,
  timing, confidence and pick guidance. The edge formatter currently rewrites
  summaries, so apply the adapter after that formatter in any future integration.

## Water data and coverage

| Input | How Phase 2 treats it |
|---|---|
| Forecast snapshot | Air, pressure, wind, light and precipitation form the weather baseline. The archive has limited hazard detail. Controlled tests supply hourly storm, wind and coverage gaps. |
| NOAA CO-OPS fields | The app can merge these fields into a freshwater request. They have no reviewed lake or reach binding and are excluded. |
| USGS | The offline parser accepts approved, unqualified 00010 water temperatures in degrees C or F and 00060 discharge in cfs. It rejects estimates, ice flags, faults and unrecognized units. |
| NDBC and Monitor My Watershed | The normalized packet supports reviewed same-water observations. The NDBC path is restricted to lakes. No lake coverage is inferred from a nearby buoy. The lake control uses a synthetic binding. |
| Missing or rejected observations | Weather history remains available. No distance-based station search or transfer of a reading into a future forecast day. |

The station binding and issue time are trusted experiment inputs. Never accept
them directly from a client. Require the same target water ID, water type,
provider, station, local report date and a configured maximum distance of at
most 10 km. Latest readings must be within six hours, have valid timestamps
and pass range and conflict checks. Prior comparisons use 24 ± 3 hours.
Unknown flow ranges do not qualify as stable. Use reach-specific thresholds.
The Niles test uses a 2 km veto and 1,300–5,100 cfs range for that control only.

The [Niles review](../../../docs/audits/river-run-st-joseph-winter-steelhead-activity-review-100.csv)
contains daily mean water temperatures and discharges for USGS 04101500.
The sensitivity study varies these 100 pairs under identical synthetic
January weather, timestamps and quality flags. It does not turn past daily
means into live data or use any River Run score. The near-freezing and high-flow
groups can overlap. River Run's adapters, configuration and behavior are untouched.

The archive with elevation has 816 missing Colorado bass combinations across
272 dates. [The setup check](availability.ts) tests state eligibility and
both seasonal month anchors before offering a selection. All 816 gaps were
flagged, with matching pike and river trout choices preserved. The underlying
catalog still needs authored rows. Without archive elevation all 13,328 requests
returned four picks. Both views reuse the same dates. Do not add their totals.

## Reproduce

From TightLinesAI run `bash scripts/winter-thermal/phase2/audit.sh` with Deno 2
and Python 3. The script uses only cached local code and the original frozen
fixture. It writes six replay files, paired CSVs and summary tables to a temporary
directory. The baseline digest covers all 4,896 original scores. The comparison
rejects mismatched rows, score bands, duplicates within a four-pick set, activity
disagreements, new missing picks and inactive overlays. The historical gear run
uses the original fixed seeds, clarity, goal and variant. Additional controls
exercise both variants, both goals, all three clarities and sensor failures.

For broader candidate regression checks, run from TightLinesAI

```sh
deno test --cached-only --no-lock --allow-read \
  --import-map=scripts/winter-thermal/phase2/overlay.json \
  supabase/functions/_shared/howFishingEngine/__tests__ \
  supabase/functions/_shared/recommenderEngine/dailyPicks/__tests__
```

Omit the import map to test the baseline. Phase 3 must independently evaluate
the parameters, establish trusted water bindings and forecast availability,
check mobile rendering, version caches and validate release and rollback.
