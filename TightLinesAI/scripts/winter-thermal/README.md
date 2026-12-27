# Phase 1 · Northern freshwater temperature experiment

**Offline evaluation only. Keep production on the existing engine.** See the
[paired results](results.md) and [original audit](../../docs/audits/todays-bite-northern-winter.md).
The baseline is commit `db278526`. There is no runtime switch, app import, cache change,
migration, background job or deployment. The app build excludes scripts.

## Run the experiment

From TightLinesAI run `bash scripts/winter-thermal/audit.sh` with Deno 2 and Python 3.
The script prints a temporary output directory. No credentials or network access are needed.
It runs tests and two separate processes for each version, with and without archive elevation.
The directory contains daily JSON results including all four selection IDs by species,
comparison CSVs with raw 0–100 scores and a Markdown summary on the app's 0–10 scale.

The baseline digest checks the location, date, water type and score for every row from
the earlier replay. If a future production model legitimately changes the baseline,
investigate and retain the original comparison before updating the reference.
The comparison rejects any new or changed missing selections, a silent no-op on picks,
unmatched cases and higher scores. The latter check is specific to Phase 1.

The scoped Deno import map applies only in the candidate process. It redirects the
shared analysis's normalization dependency and the weather dependency of the Tackle Box
draw. All other modules use their actual implementations. Tackle Box uses both the
shared outlook and a separate weather calculation to choose gear. Changing only the
outlook changed activity descriptions but left all selection IDs unchanged in the
first experiment. The second path now uses the same history without changing the
species catalog, seasonal availability or selection algorithm.

## Calibration hypotheses

[The model](candidate.ts) contains 42 monthly air-temperature anchors. These are
testable engineering assumptions, not measured fish activity or safe ice estimates.
The seven region keys match the seasonal notice. Each gets its own neutral point.
High country and Alaska use lower neutral points than the interior Midwest.
Cubic interpolation between local calendar dates tapers the effect in November,
strengthens it through mid-December and eases it in March and April. The candidate
bypasses every other region, May–October, both coastal contexts and reports without a
valid daily air midpoint. It retains the existing score for those cases.

- Daily input is the midpoint of the high and low in °F. The 48-hour component weights
  today twice as much as each of the two preceding days. It supplies 40% of the signal.
  Means of the preceding 3, 7 and 14 days supply 25%, 20% and 15%. Windows intentionally overlap.
- A recent cold turn takes effect immediately. Warmth needs corroboration from recent
  history. The open-water curve runs from −2 at 18°F through −0.75 at 32°F to zero
  at the interpolated regional neutral point. Sustained warmth relaxes the restriction.
  The existing thermal component is an upper bound, preserving stronger penalties
  and preventing a score increase. The original engine still supplies all other
  factors. The candidate replaces excessive positive thermal credit without editing
  the shared production tables.
- The first attempt removed all winter Prime scores. The revised recovery rule lets
  support return earlier when both longer means support a thaw. For Tackle Box the
  same thermal signal can increase cold exposure and dampen warmth. No calendar-only
  deduction is applied to the composite score.
- Prior windows require 2/3, 5/7 and 10/14 valid days. Missing windows use the lower
  of today and freezing for the exposure estimate. Missing long history cannot establish
  a sustained thaw. For mild shoulder months, a consistently warm recent window
  can return the calculation to its original value without assuming a freeze.
  Missing slots never shift dates. A numeric 0°F is valid. The current
  provider adapter converts some missing values to zero, so preserve source nulls before
  wiring this model into any production adapter. A true zero and a converted zero
  cannot be distinguished downstream.
- The offline harness adds history from the existing forecast arrays before those arrays
  are discarded. Index 14 is today. Each forecast day uses only preceding slots, including
  earlier forecast days. The most recent 14 slots needed for day six end at index 19.
  The experiment does not infer water temperature, ice cover, or access from air.

## Regression checks

The 484 existing engine and daily picks tests passed in each process. Two issues
surfaced during development. Promoting the label to very cold could invent a midday
warming window, and sparse recent history could overpower April runoff improvements.
Both were corrected without editing the existing tests. Ten targeted tests run in
each mode, including all context/region/month combinations for a cold fixture and
seven forecast offsets across New Year. To repeat the broader test suites from
TightLinesAI with the Deno dependencies cached, run

```sh
for model in baseline candidate; do
  set --
  if [ "$model" = candidate ]; then
    set -- --import-map=scripts/winter-thermal/candidate.import-map.json
  fi
  deno test --cached-only --no-lock --allow-read "$@" \
    supabase/functions/_shared/howFishingEngine/__tests__ \
    supabase/functions/_shared/recommenderEngine/dailyPicks/__tests__ || exit 1
done
```

## Findings and release decision

The paired replay matched all 4,896 original scores. Traverse City on February 7, 2024
moved from 9.8 to 6.2 for lakes and 9.0 to 6.2 for rivers. Anchorage on February 16,
2025 moved from 8.4 to 4.8 for lakes. The prior week there never exceeded 29.5°F.
A more sustained Michigan warm period on December 26, 2023 retained an 8.7 lake score.

**Do not promote these parameters yet.** The 1,116 January cases produced no Good
scores and the 1,629 winter river cases produced no Prime scores. Four locations
had no Good winter score. This may overcorrect on open rivers and unusually mild
waters. Phase 2 should evaluate faster river recovery, representative water
measurements, flow, timing, recommendation explanations and thermal labels. Preserve
the frozen examples and test productive cold-water fisheries independently.
The shared model does not change River Run, PierCast, Water Reader or Color Picker.

The Colorado state gate admits some bass combinations for which the Mountain Alpine
seasonal catalog has no matching rows. With archive elevation, 816 attempts failed
in both versions, all at Dillon. Every attempt is counted and the corresponding
errors are retained in the JSON. Without elevation, Dillon resolves to Mountain West,
and all 13,328 attempts succeeded per model. The forecast snapshot path may omit
elevation. Confirm actual data availability before changing catalog coverage.
Do not silently substitute another region for a missing species row.

## Evidence and limitations

Weather data from [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The compressed fixture
contains the selected imperial-unit weather series, timezone and elevation from the
original audit. Unused metadata and hourly date strings were removed and sites were
grouped by winter. The replay preserves the original 24 hourly slots and local noon
offset, including its daylight-saving approximation. Preceding 14-day records warm up
each series. The paired windows cover December–February 2023–24 and November–April
2024–25. Only December through February count toward the two-winter comparison.

Each site-day tests a generic lake and river. The Tackle Box comparison uses all
state-eligible species in the four supported groups with stained water, all-purpose
goal, variant A and identical seeds. No live sessions or subscriptions are involved.
Weather reconstructions, fixed species scenarios and these parameters cannot
establish real catch accuracy. These dates were used for calibration. Reserve other
locations and winters for independent validation in Phase 3.
