# Daily Picks Recommender Maintenance

This is the current maintainer map for the FinFindr deterministic daily lure/fly recommender.

The production feature is the daily-picks 2x2 recommender: Set A and Set B, each with a top lure, honorable lure, top fly, and honorable fly.

## Active Runtime

- Edge entry: `supabase/functions/recommender/index.ts`
- Session/cache layer: `supabase/functions/recommender/dailyPicksSession.ts`
- Daily-picks engine: `supabase/functions/_shared/recommenderEngine/dailyPicks/`
- Shared contracts: `supabase/functions/_shared/recommenderEngine/contracts/`
- Catalog and generated seasonal rows: `supabase/functions/_shared/recommenderEngine/v4/`
- Frontend mirror contracts: `lib/recommenderContracts.ts`
- App screens:
  - `app/recommender.tsx`
  - `components/fishing/RecommenderView.tsx`

The directory name `recommenderEngine/v4` is historical. It is still active because it holds the current catalog, candidate factory, and generated seasonal rows. Do not delete or rename it without a deliberate migration.

## Current Product Rules

- Species: largemouth bass, smallmouth bass, northern pike, trout.
- Trout is river-only.
- LMB, SMB, and pike support freshwater lake/pond and freshwater river where state/species gating allows them.
- Water clarity: clear, stained, dirty/murky.
- Goals: All Purpose and Big Fish.
- Regional seasonal anchors and today’s weather determine the candidate pool. The selection draws within that pool with a stable seed.
- Set A and Set B should differ when credible alternatives exist.

## Core Invariants

- Species truth comes first. Do not make fake catalog tags to force usage.
- Blend adjacent regional month anchors around the 15th. Check species, water type, depth, pace, and explicit exclusions for every entrant.
- Use air-temperature history, wind, light, and the rainfall-based runoff proxy independently of the overall Today’s Bite rating. Wind and light use the usable daylight hours when there is an hourly forecast.
- Use the same eligibility seed for Set A and Changeup. Keep the draw reproducible for a stored session. Do not shuffle the full list when its membership changes.
- Preserve the lead and backup distinction with a different presentation and, where possible, a different family.
- Changeup must use fresh exact IDs whenever two fresh picks per gear are qualified. Present different tactics where the pool allows them.
- Track lead and backup frequency separately. Treat high shares and narrow pools as review findings, with weather and calendar context.
- Prefer widely applicable options on ordinary trips and credible trophy options for Big Fish. Keep specialist presentations tied to their conditions.

## Main Tuning Files

- Seasonal interpolation: `dailyPicks/runDailyPicksSurface.ts`
- Weather, eligibility, and seeded draws: `dailyPicks/drawDailyPicks.ts`
- Condition and response copy: `dailyPicks/buildDailyScenario.ts`, `dailyPicks/whyThisCopy.ts`, and `dailyPicks/shapeDailyPicksResponse.ts`
- Catalog profiles: `v4/candidates/lures.ts` and `v4/candidates/flies.ts`
- Seasonal source CSVs: `data/seasonal-matrix/*.csv`
- Artwork mappings and fit audit: `lib/lureImages.ts`, `lib/flyImages.ts`, and `scripts/recommender-artwork-qa.cjs`

The earlier score-based selector and its archive reports are historical references. The current response retains its numeric pick-score field for older app clients. The draw does not use that field.

## Audit Commands

```sh
deno test --no-lock --allow-read --allow-env=OPEN_METEO_API_KEY,OPEN_METEO_BASE_URL supabase/functions/_shared/recommenderEngine supabase/functions/recommender
node scripts/recommender-artwork-qa.cjs
deno run --no-lock --allow-read scripts/audit/replay-daily-picks-pools.ts \
  /absolute/path/to/baseline/supabase/functions/_shared \
  docs/audits/todays-bite-weather-refinement/weather-2025.json.gz 6 > /tmp/daily-picks-pools.json
```

The comparison runs every supported species, region, month, and water type with all clarity and goal combinations. It reports the lead and backup distributions, Changeup repeats, weather and calendar sensitivity, and the size of the qualified pools. The frozen archive is public weather reanalysis. Regional proxy cases test full matrix coverage, while routed cases only use the coordinate-derived region.

## Seasonal Row Workflow

Edit CSVs in `data/seasonal-matrix/`, then regenerate and validate:

```sh
npm run gen:seasonal-rows-v4
npm run check:seasonal-matrix
deno test -A supabase/functions/_shared/recommenderEngine/__tests__/generatedSeasonalIntegrity.test.ts
```

Only change seasonal rows for proven species/region/month/water-type biology. Do not widen rows simply to increase variety.

## Catalog Workflow

Catalog changes belong in:

- `supabase/functions/_shared/recommenderEngine/v4/candidates/lures.ts`
- `supabase/functions/_shared/recommenderEngine/v4/candidates/flies.ts`

After catalog edits, run:

```sh
deno test -A supabase/functions/_shared/recommenderEngine/v4/__tests__/catalog.validation.test.ts supabase/functions/_shared/recommenderEngine/v4/__tests__/factory.invariants.test.ts
deno test -A supabase/functions/_shared/recommenderEngine/dailyPicks/__tests__
```

Catalog changes should be guide-correct. Do not add tags, species eligibility, water eligibility, or clarity strength only to move usage numbers.

## Commit Hygiene

- Keep recommender cleanup and recommender behavior changes in separate commits.
- Do not commit generated audit reports unless explicitly needed for a handoff.
- Do not mix unrelated app or water-reader changes into recommender commits.
