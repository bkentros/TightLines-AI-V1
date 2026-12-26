# Salmon River — New York onboarding dossier

**River ID:** `salmon_ny`

**State/region:** `NY` / `great_lakes`

**Research date:** 2026-08-31

**Status:** `released`

**Guide:** `docs/river_run_onboarding.md`

## 1. Decisions and evidence ledger

- Foundation accepted for public release configuration v3.
- Released run profiles: fall Chinook, fall coho, fall-entry Washington-strain
  Steelhead, and fall lake-run Brown Trout.
- Separate Steelhead decisions: Skamania summer-run is excluded after NYSDEC
  documented discontinuation after the 2021 stocking; the March-April
  spring-entry/spawn phase is retained as a separate future candidate because
  `spring_warming` is not implemented. Neither is merged into fall-entry
  Steelhead.
- Atlantic Salmon is a recurring but small, separately timed candidate. It
  remains engine-gated because River Run has no Atlantic
  migration-target/biology/Activity contract; it is not represented as Pacific
  salmon or Brown Trout.
- Owner accepted all configured New York runs and explicitly authorized public
  promotion, deployment, and store builds on 2026-09-01.
- NYSDEC's 2026 guide, current Great Lakes/Salmon River regulations, and Fish
  and Wildlife emergency-regulation page were rechecked on 2026-09-01; no
  conflicting emergency regulation was listed.

Contradiction search completed by/date: Codex / 2026-08-31

Independent falsification review by/date: separate primary-source and code-contract pass / 2026-08-31

| ID   | Authority/title                                                     | Direct source                                                                                                                        | Date/data                               | Facts supported                                                                                                                                            | Scope/limitations                                                                                      |
| ---- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| S-01 | NYSDEC Salmon River                                                 | https://dec.ny.gov/places/salmon-river                                                                                               | current; checked 2026-08-31             | 17-mile identity, species, annual stocking, PFR access, late-October-through-spring Steelhead                                                              | Fishing overview; exact rules come from S-02                                                           |
| S-02 | NYSDEC Great Lakes tributary regulations                            | https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries                                               | current; checked 2026-08-31             | Reach, hour, tackle, fly-section, hatchery-property rules                                                                                                  | Recheck immediately before release and fishing                                                         |
| S-03 | NYSDEC Salmon River Fisheries Management Plan                       | https://extapps.dec.ny.gov/docs/fish_marine_pdf/r7srmp2017.pdf                                                                       | 2018 plan; evidence through 2017        | Chinook late-August entry/September build/early-October peak; coho same period but shorter/rapid; distinct Washington winter and Skamania summer histories | Older plan checked against S-04/S-05/S-06                                                              |
| S-04 | NYSDEC 2022-26 Lake Ontario stocking strategy                       | https://extapps.dec.ny.gov/docs/fish_marine_pdf/lostockingstrategy.pdf                                                               | allocations based on 2022 cap           | Salmon: 300,000 Chinook, 157,450 Steelhead; primary broodstock/destination fishery                                                                         | Allocations can change annually                                                                        |
| S-05 | NYSDEC 2023 Lake Ontario annual report                              | https://dec.ny.gov/sites/default/files/2025-02/lakeontarioannualreport.pdf                                                           | 2023                                    | 70,225 coho released at Altmar; Skamania discontinued after 2021 stocking                                                                                  | Stocking is not adult abundance                                                                        |
| S-06 | NYSDEC tributary salmon guidance                                    | https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/pacific-salmon-fishing | current                                 | Controlled-river salmon peak mid-Sep.-mid-Oct.; coho/Chinook lifecycle                                                                                     | Lakewide guidance refined by S-03                                                                      |
| S-07 | USGS Salmon River at Pineville 04250200                             | https://waterdata.usgs.gov/monitoring-location/USGS-04250200/                                                                        | live probe 2026-08-31; record from 1992 | 15-minute flow/height; latest probe 236 CFS and 5.36 ft; no current 00010                                                                                  | Middle/upper regulated mainstem only                                                                   |
| S-08 | NYSDEC Salmon River access                                          | https://dec.ny.gov/places/salmon-river                                                                                               | current; checked 2026-08-31             | 19 named mainstem public access locations from Pine Grove/Port Ontario through Upper Fly, plus two tributary locations                                      | Tributary-only Orwell Brook and Trout Brook are outside this mainstem product; listings do not override signs/private property |
| S-09 | NYSDEC hatchery system                                              | https://dec.ny.gov/things-to-do/freshwater-fishing/hatcheries                                                                        | current                                 | Hatchery collects Chinook, coho, Steelhead broodstock                                                                                                      | No audited recurring count feed/freshness contract                                                     |
| S-10 | NYSDEC 2023 Lake Ontario annual report, tributary survey tables 3-7 | https://dec.ny.gov/sites/default/files/2025-02/lakeontarioannualreport.pdf                                                           | 2022-23 survey; report 2024             | Brown Trout: 1,671 estimated catch vs. 6,284 long-term mean; Atlantic Salmon: 329, all in Sep.-Oct.; Steelhead: 48,887                                     | Survey estimates are not live abundance; one season is combined with long-term and management evidence |
| S-11 | NYSDEC Atlantic Salmon Fisheries Management Plan 2023-2026          | https://extapps.dec.ny.gov/docs/fish_marine_pdf/loatlanticsalmonplan.pdf                                                             | 2023-26                                 | Salmon River is a selected tributary; summer fishery objective and stocked, low-abundance recurring returns                                                | Does not supply an implemented River Run lifecycle or precise full calendar                            |
| S-12 | NYSDEC 2026 regulations and Fish/Wildlife regulatory revisions     | https://dec.ny.gov/sites/default/files/2026-03/fishguide26.pdf ; https://dec.ny.gov/regulatory/regulations/proposed-emergency-recently-adopted-regulations/fish-wildlife-revisions | current; checked 2026-09-01 | Salmon River reach, seasonal tackle/hours, fly-section rules; no active Fish and Wildlife emergency regulation listed | Same-day release check; users must still verify current rules and posted boundaries |

## 2. Identity and corridor

Canonical river is the Oswego County Salmon River from Lake Ontario at Port
Ontario to the Lighthouse Hill Reservoir tailrace, excluding other Salmon Rivers
and all reservoir water. Runtime region is `great_lakes`; timezone is
`America/New_York`. The configured corridor is 17 miles.

## 3. Canonical reaches

| Reach              | Boundaries                            | Role        | Gauge         | Decision                                        |
| ------------------ | ------------------------------------- | ----------- | ------------- | ----------------------------------------------- |
| `salmon_ny_lower`  | Port Ontario to Pulaski               | lower entry | no            | Estuary/lower river; Pineville not extrapolated |
| `salmon_ny_middle` | Pulaski to Pineville                  | middle/core | USGS 04250200 | Accepted flow/height reach                      |
| `salmon_ny_upper`  | Pineville to Lighthouse Hill tailrace | terminal    | no            | Altmar/fly-section context; reservoir excluded  |

## 4. Barrier and passage inventory

| Barrier/control                        | Status/passage                                                              | Species decision                                      | Product treatment                       |
| -------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------- |
| Lighthouse Hill Reservoir dam/tailrace | Active terminal impoundment; no supported upstream chain                    | All configured runs end at marked tailrace            | Exact upstream limit; reservoir omitted |
| Hatchery/Beaverdam Brook collection    | Broodstock collection and property closures; not an upstream mainstem route | Establishes recurring returns, not whole-river counts | Count unavailable; obey exclusions      |

Mouth-to-endpoint chain for each configured run is Lake Ontario → lower Salmon →
Pulaski/Pineville mainstem → Altmar/tailrace. No downstream barrier interrupts
that supported chain.

## 5. Species endpoints and passage chains

| Run                       | Endpoint                 | Distribution decision                                                |
| ------------------------- | ------------------------ | -------------------------------------------------------------------- |
| Fall Chinook              | Lighthouse Hill tailrace | broad; 10/10 portfolio ceiling                                       |
| Fall coho                 | Lighthouse Hill tailrace | sectional/rapid ascent; 8/10                                         |
| Fall-entry Steelhead      | Lighthouse Hill tailrace | broad fall-entry phase; 9/10; winter/spring presentation not claimed |
| Fall lake-run Brown Trout | Lighthouse Hill tailrace | sectional; 5/10; living repeat spawners may hold or return lakeward  |

## 6. Regulations

NYSDEC Lake Ontario tributary rules apply, with Salmon River-specific night,
terminal-tackle, floating-lure, fly-only, release, hatchery-property, and
seasonal boundaries. Public reminder: check the current NYSDEC page and every
posted sign; section names never imply uniform legality, access, parking, or
safe entry.

## 7. Source and capability audit

| Capability                        | Decision              | Exact limitation                                                                   |
| --------------------------------- | --------------------- | ---------------------------------------------------------------------------------- |
| Gauge Read                        | flow/height available | Pineville middle/upper mainstem only; 2-hour freshness; 15-minute cadence verified |
| Historical water-temperature norm | unavailable           | Pineville exposes only flow/height; no continuous 00010 archive exists. Occasional field measurements and a one-summer 1986 study cannot support a multi-year exact-date fall norm |
| Fish Counts                       | unavailable           | No recurring source with report/observation freshness and revision semantics       |
| Fishing Shape                     | unavailable           | No owner-accepted release-aware absolute bands/replay                              |
| Activity                          | weather-only, Limited | Pineville light/precipitation; flow, counts, and air temperature contribute zero   |

## 8. Spot Finder

Accepted for hidden review with all 19 currently named NYSDEC mainstem access
locations: seven lower, five middle, and seven upper. North/south entries remain
distinct. Orwell Brook and Trout Brook are not silently folded into the
mainstem product because they are tributary locations. All entries remain
unranked and subject to fly-section, hatchery-property, night, PFR, parking,
and posted restrictions; each record links to the official list and gives its
published road locator.

### Early approach and per-run phase plan

| Early approach label | Receiving-water relationship | Source/evidence IDs | Separate-rule limitation | Before Migration + Beginning decision |
| --- | --- | --- | --- | --- |
| Lake Ontario off Port Ontario, the estuary, and Salmon River mouth | receiving lake/estuary to lower mainstem | S-01, S-02, foundation corridor | broad direction only; lake/estuary rules and access are separate | accepted throughout Before Migration and Beginning |

| Run | Plan version | Beginning | Building early | Building established | Building broad | Peak | Tapering | Ending | Evidence rationale |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chinook | `salmon_ny_fall_chinook-seasonal-zone-v3-2026-09-01` | lower | middle | middle | middle + upper | all three | middle + upper | middle + upper | independently researched spawning progression below Lighthouse Hill; Building leaves the mouth/lower approach |
| Coho | `salmon_ny_fall_coho-seasonal-zone-v3-2026-09-01` | lower | middle | middle | middle + upper | all three | middle + upper | middle + upper | separate coho calendar/distribution; Building leaves the mouth/lower approach |
| Steelhead | `salmon_ny_fall_steelhead-seasonal-zone-v3-2026-09-01` | lower | middle | middle | middle + upper | all three | all three | all three | living fall-entry fish retain fresh-entry and established holding contexts after Peak |
| Brown Trout | `salmon_ny_fall_brown_trout-seasonal-zone-v3-2026-09-01` | lower | middle | middle | middle + upper | all three | middle + upper | middle + upper | repeat-spawner geography without mortality/departure claim; Building leaves the mouth/lower approach |

## 9. Candidate species/run matrix

| Candidate run                             | Recurrence/opportunity                                     | Calendar/life history                       | Decision                                |
| ----------------------------------------- | ---------------------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| Fall Chinook                              | flagship wild+hatchery return                              | late Aug.-Nov.; early-Oct core; semelparous | hidden profile                          |
| Fall coho                                 | recurring stocked return; short/rapid ascent               | Sep.-Nov.; independent curve; semelparous   | hidden profile                          |
| Washington Steelhead — fall entry         | dependable entry begins late Oct.                          | Oct.-Dec.; iteroparous                      | hidden profile                          |
| Washington Steelhead — spring entry/spawn | another group enters Mar.-Apr.                             | separate spring-warming lifecycle           | engine-gated future profile; not merged |
| Skamania Steelhead — summer               | historic run declined; strain discontinued after 2021      | distinct summer life history                | unsupported; affirmative S-05 evidence  |
| Lake-run Brown Trout — fall spawn         | recurring tributary fishery; 1,671 estimated 2022-23 catch | Sep.-Dec.; November crest; iteroparous      | hidden profile; conservative 5/10       |
| Atlantic Salmon — summer/fall return      | stocked annually; 329 estimated in Sep.-Oct. 2022          | distinct native, iteroparous lifecycle      | engine-gated; hidden and not merged     |

## 10. Species/run records

| Run ID                       | Window (pre-run → tail) | Presence                                                 | Activity version                                                          |
| ---------------------------- | ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `salmon_ny_fall_chinook`     | Aug 1 → Nov 10          | 10/10 broad; independent 8-anchor curve                  | `salmon_ny_fall_chinook-weather-activity-v1-release`                 |
| `salmon_ny_fall_coho`        | Aug 15 → Nov 20         | 8/10 sectional; independent curve                        | `salmon_ny_fall_coho-weather-activity-v1-release`                    |
| `salmon_ny_fall_steelhead`   | Sep 20 → Dec 31         | 9/10 broad fall-entry; retained fish not declared absent | `salmon_ny_fall_steelhead-weather-activity-v4-stage-shape-release`   |
| `salmon_ny_fall_brown_trout` | Aug 25 → Dec 20         | 5/10 sectional; repeat-spawner curve                     | `salmon_ny_fall_brown_trout-weather-activity-v3-stage-shape-release` |

Stage, Activity, and Seasonal Presence are available in hidden review. Fishing
Shape, Push, and Migration Timing are explicitly unavailable. Coho Ending uses a
49 cap. Steelhead and Brown Trout use a true 69 weather-only maximum because
measured temperature—their primary omitted driver—is unavailable; neither
receives a salmon mortality curve.

| Run | Pre | Staging | Beginning | Build established / broad | Peak start /
center / end | Taper end | End / late / copy tail | | --- | --- | --- | --- |
--- | --- | --- | --- | --- | | Chinook | Aug 1 | Aug 15 | Aug 25-Sep 5 | Sep 6
/ Sep 15 | Sep 20 / Oct 1 / Oct 15 | Oct 25 | Nov 1 / Nov 10 / Nov 15 | | Coho |
Aug 15 | Aug 25 | Sep 5-15 | Sep 16 / Sep 25 | Oct 1 / Oct 8 / Oct 20 | Nov 5 |
Nov 12 / Nov 20 / Nov 25 | | Steelhead, fall entry | Sep 20 | Oct 1 | Oct 20-31
| Nov 1 / Nov 10 | Nov 15 / Nov 25 / Dec 10 | Dec 20 | Dec 28 / Dec 31 / Jan 2 |
| Brown Trout, fall | Aug 25 | Sep 5 | Sep 15-30 | Oct 1 / Oct 15 | Nov 1 / Nov
10 / Nov 20 | Dec 5 | Dec 15 / Dec 20 / Dec 25 |

### Activity tuning and fixed replay

| Stage      | Block                                       | Usable days | Samples | Result                                                                              |
| ---------- | ------------------------------------------- | ----------: | ------: | ----------------------------------------------------------------------------------- |
| all stages | all four named blocks, Chinook              |       1,672 |   6,688 | 100% coverage; Peak mean 78.48; zero coded invariants                               |
| all stages | all four named blocks, coho                 |       1,672 |   6,688 | 100% coverage; Peak mean 77.32; zero coded invariants                               |
| all stages | all four named blocks, fall-entry Steelhead |       1,748 |   6,992 | 100% coverage; repeat-spawner invariance and strict Peak-mean gate passed |
| all stages | all four named blocks, Brown Trout          |       2,033 |   8,132 | 100%; Peak mean 65.57; repeat-spawner and stage-shape invariants passed             |

Mean daily Activity by Stage (2007-2025; em dash means the stage is outside the
scored replay):

| Run         |   Pre | Beginning | Building |  Peak | Tapering | Ending | Post-run |
| ----------- | ----: | --------: | -------: | ----: | -------: | -----: | -------: |
| Chinook     | 70.94 |     69.66 |    76.65 | 78.48 |    71.76 |  59.89 |    45.47 |
| Coho        | 68.97 |     70.88 |    76.09 | 77.32 |    71.80 |  56.89 |    45.45 |
| Steelhead   | 61.50 |     63.24 |    63.04 | 66.52 |    65.67 |  65.19 |    65.88 |
| Brown Trout | 60.49 |     59.68 |    62.18 | 65.57 |    64.28 |  63.73 |    64.09 |

| Iteration | Fields changed                                                    | Evidence/product reason                                               | Full replay                                    | Decision                   |
| --------- | ----------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------- | -------------------------- |
| 1         | source reach/weather-only inputs                                  | no compatible live temperature                                        | 2007-25                                        | accepted for hidden review |
| 2         | removed prohibited outcome phrase                                 | controlled copy invariant                                             | complete rerun                                 | accepted                   |
| 3         | coho Ending cap 42→49                                             | preserve short calendar and ≤2-point continuity                       | complete rerun                                 | accepted                   |
| 4         | Steelhead Peak +2, Ending/Post -1; true max 69                    | preserve a modest historical fall crest without mortality shaping     | complete rerun; Peak 66.52 highest; max step 1 | accepted for hidden review |
| 5         | Brown Trout added; Peak +5, Taper -1, Ending/Post -2; true max 69 | direct recurring-run evidence plus missing primary temperature driver | complete 2007-25 replay; Peak 65.57 highest    | accepted for hidden review |

Artifacts:
`docs/audits/river-run-salmon-ny-{chinook,coho,steelhead,brown-trout}-weather-activity-replay.json`;
each artifact contains the stage-by-block distribution, label, cap, leader, and
invariant records.

## 11. Configuration reconciliation

`SALMON_NY_RIVER_PROFILE` and four run profiles in
`config/onboarding/newYork.ts` reconcile identity, reaches, endpoint, source
exclusion, every calendar boundary, strength, distribution, anchors, weights,
caps, evidence, and hidden audit state. Spot Finder consumes the same three
reach IDs. `publicAudit.isEnabled` is true for every released run; Atlantic
Salmon has no runtime profile.

## 12. Acceptance and release record

| Gate                                                                   | Result                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Foundation/barrier/regulation/source reach                             | accepted for hidden implementation                                           |
| USGS live/no-temperature probe                                         | passed 2026-08-31                                                            |
| Chinook/coho fixed replay and controlled Activity QA                   | passed; 100% coverage, zero coded invariants                                 |
| Steelhead/Brown fixed replays                                          | 100% coverage; all coded invariants and strict Peak-highest mean gate passed |
| Fishing Shape/historical temperature/Fish Counts                       | explicitly unavailable and fail closed; no Pineville temperature norm invented |
| Seasonal Zone/Spot Finder alignment                                    | 19 mainstem accesses across three audited sections; every active run day mapped |
| River-picker artwork                                                   | medium corridor illustration mapped to `salmon_ny`; UI coverage gate passed |
| Automated implementation gate                                         | 406 engine + 58 endpoint tests; 1,425 fixtures; UI, visual, type, packet, and 161-entry live Spot-source audits passed |
| Rendered owner acceptance                                              | accepted 2026-09-01                                                          |
| Public registry, migrations, deployment, production smoke, commit/push | promoted; migrations matched through `20260831120000`; function v36 ACTIVE; all 11 NY public snapshots passed; final commit/push follows |

## 13. Correction and learning ledger

| Date       | Finding                                                                         | Correction/safeguard                                                                        |
| ---------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 2026-08-31 | Skamania could hide a distinct summer history                                   | Separate candidate plus affirmative discontinuation; never merged                           |
| 2026-08-31 | Weather-only copy regex rejected a negated outcome claim                        | Phrase removed; full interval rerun                                                         |
| 2026-08-31 | Short coho tail produced a 3-point step                                         | Versioned 49 Ending cap used instead of extending biology                                   |
| 2026-08-31 | Brown Trout and Atlantic Salmon were initially absent from the candidate record | Brown Trout implemented independently; Atlantic documented as engine-gated and kept hidden  |
| 2026-08-31 | Cold late-season weather could exceed the intended repeat-spawner crest         | Small versioned stage responses and true 69 maximum; full replay plus daily-zone regression |
| 2026-08-31 | Initial Spot Finder sampled three locations and included tributary-only Trout Brook | Expanded to all 19 named mainstem accesses; excluded both tributary-only locations from mainstem recommendations |
| 2026-08-31 | A historical Pineville water-temperature average was requested                  | USGS parameter inventory and archive probe found no continuous 00010 series; retained explicit unavailability instead of manufacturing a norm |
| 2026-08-31 | River selector lacked intentional size artwork                              | Added the medium corridor illustration and a permanent UI coverage assertion |
| 2026-08-31 | Spot Finder lacked useful nearby-water orientation before dependable entry and used a shared progression shape | Added a non-access Port Ontario/Lake Ontario/estuary orientation plus separately reconciled Chinook, coho, Steelhead, and Brown Trout phase-reach plans; late living Steelhead retain all reaches while spawning runs emphasize established middle/upper water |
| 2026-09-01 | V1 hid early direction before the narrower staging date | V2 shows the sourced approach throughout Before Migration and Beginning as broad fishing direction, never as verified access |
| 2026-09-01 | Building could retain the lower mouth/approach reach | V3 universally removes every Beginning reach from all Building phases and shifts recommendations to middle/upstream river water |
| 2026-09-01 | Owner accepted New York and authorized public/store release | Rechecked current 2026 NYSDEC regulations, promoted exact public registries and runtime allowlist, deployed function v36, and verified all 11 NY snapshots while Washington remained hidden |


## Phase 1 winter release · 2026-12-25

This entry supersedes the historical fall-only scope above. The owner directly authorized public release without an owner-review step. Configuration lives in `config/winterExpansion.ts` under the shared River Run engine. The public run ID is `salmon_ny_winter_steelhead` and the annual score window is Dec 29 – Feb 28.

Carry 90.9375% of the existing 9/10 broad ceiling at the handoff. Pineville weather ranks daylight only. Keep discharge separate and recheck dam releases. Start in the middle reach. The upper corridor excludes Upper Fly during winter. Lower Fly has its own rules. Each active phase retains the existing steelhead corridor. Fall remains the only scored report from the December 21 preview through the final fall day. The handoff occurs at local midnight.

Checked [DEC steelhead fisheries](https://extapps.dec.ny.gov/docs/fish_marine_pdf/glfishing.pdf) and [tributary restrictions](https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries). The calendar and strength are model estimates. Agency records support seasonal occurrence. Neither the dates nor the score grant access or establish a catch probability.

### Activity tuning and fixed replay

Air pattern 60%, light 40%. Maximum 64 today and 62 tomorrow. Confidence is Limited. Air cannot establish water temperature. No direct Push or comparative Migration Timing is scored.

| Stage | Block | Usable days | Samples | Min | p10 | Mean | Median | p90 | Max |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| beginning | early | 50 | 50 | 14 | 16 | 33.4 | 25 | 56 | 61 |
| beginning | middle | 50 | 50 | 12 | 15 | 33.24 | 25 | 56 | 61 |
| beginning | late | 50 | 50 | 11 | 16 | 33.26 | 25 | 55 | 61 |
| building | early | 190 | 190 | 10 | 14 | 25.04 | 19 | 50 | 58 |
| building | middle | 190 | 190 | 8 | 13 | 24.63 | 19 | 50 | 58 |
| building | late | 190 | 190 | 10 | 14 | 24.89 | 20 | 50 | 56 |
| peak | early | 50 | 50 | 11 | 14 | 25.1 | 21 | 49 | 56 |
| peak | middle | 50 | 50 | 8 | 11 | 24.46 | 21 | 50 | 55 |
| peak | late | 50 | 50 | 10 | 12 | 24.8 | 21 | 46 | 55 |
| tapering | early | 10 | 10 | 14 | 14 | 24.7 | 20 | 45 | 53 |
| tapering | middle | 10 | 10 | 15 | 15 | 24.6 | 19 | 44 | 53 |
| tapering | late | 10 | 10 | 14 | 14 | 25.3 | 18 | 50 | 53 |
| ending | early | 10 | 10 | 14 | 14 | 26.2 | 22 | 35 | 56 |
| ending | middle | 10 | 10 | 14 | 14 | 26.1 | 21 | 36 | 56 |
| ending | late | 10 | 10 | 15 | 15 | 27 | 21 | 38 | 56 |

| Iteration | Fields changed | Evidence and decision |
|---|---|---|
| Winter v1 | Calendar, source isolation, daylight response, corridor | 310 of 310 winter days scored. Five-season median 21. Retain the capped response after testing cold, mild, warming and abrupt swings. All replay invariants passed. |

[Full replay](../../../audits/river-run-salmon-ny-winter-steelhead-activity-replay.json) · [100 sampled dates](../../../audits/river-run-salmon-ny-winter-steelhead-review-100.csv) · [Phase record](../../../audits/river-run-winter-steelhead-expansion.md)

Recheck on a regulation change, changed access or barrier operation, loss of the scoped source, new adult-return data or altered client seasonal rendering. No schema or cron change.

### December 25, 2026 production check

Both legacy and current public catalogs list `salmon_ny_winter_steelhead`. Subscriber snapshots verified the public preview until December 29. The iOS and Android production update targets runtime 1.19. See the [release verification record](../../../audits/river-run-winter-steelhead-expansion.md#production-verification).
