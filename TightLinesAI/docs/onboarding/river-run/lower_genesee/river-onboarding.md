# Lower Genesee River — New York onboarding dossier

**River ID:** `lower_genesee`

**State/region:** `NY` / `great_lakes`

**Research date:** 2026-08-31

**Status:** `released`

**Guide:** `docs/river_run_onboarding.md`

## 1. Decisions and evidence ledger

- Foundation accepted for public release configuration v3 from Lake Ontario to natural
  Lower Falls.
- Released profiles: fall Chinook, fall-entry Steelhead, and fall lake-run Brown
  Trout.
- Coho was fully researched but excluded from configuration: historical
  occurrence/stocking is documented, while the current 2022-26 strategy
  allocates zero coho to the west-central area and does not establish a
  dependable recurring Genesee run. It remains `research_unresolved`, not erased
  as absent.
- Spring-entry/spawn Steelhead remains a separate engine-gated future candidate;
  it is not merged into fall entry.
- Atlantic Salmon was searched independently. Current management identifies
  Salmon River and select tributaries, not a dependable Lower Genesee run; this
  remains `research_unresolved` and unconfigured.
- Owner accepted all configured New York runs and explicitly authorized public
  promotion, deployment, and store builds on 2026-09-01. NYSDEC's 2026 guide,
  current Great Lakes tributary regulations, and Fish and Wildlife emergency-
  regulation page were rechecked the same day with no conflict found.

Contradiction search completed by/date: Codex / 2026-08-31

Independent falsification review by/date: separate primary-source and code-contract pass / 2026-08-31

| ID   | Authority/title                                                     | Direct source                                                                                                                        | Date/data                       | Facts supported                                                                                                                                                  | Scope/limitations                                                                                    |
| ---- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| G-01 | NYSDEC Lower Genesee PFR                                            | https://dec.ny.gov/sites/default/files/pfrgeneseriv.pdf                                                                              | current map; checked 2026-08-31 | Lower Falls endpoint, Seth Green access, historical Chinook/coho/Steelhead stocking/occurrence                                                                   | Historic stocking text is not current allocation                                                     |
| G-02 | NYSDEC Great Lakes tributary regulations                            | https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries                                               | current                         | Route 104-to-Lower Falls seasonal reach, hours/gear/limits                                                                                                       | Recheck before release/fishing                                                                       |
| G-03 | NYSDEC 2022-26 stocking strategy                                    | https://extapps.dec.ny.gov/docs/fish_marine_pdf/lostockingstrategy.pdf                                                               | 2022 allocations                | Genesee: 111,400 Chinook, 35,000 Steelhead; primary west-central Chinook fishery; big-river Steelhead rank 4/highest catch-rate subscore; zero west-central coho | Allocations can change; zero allocation does not prove zero strays                                   |
| G-04 | NYSDEC 2023 annual report                                           | https://dec.ny.gov/sites/default/files/2025-02/lakeontarioannualreport.pdf                                                           | 2023                            | 35,000 Genesee Steelhead stocked; no Genesee coho row                                                                                                            | Juvenile stocking, not adult abundance                                                               |
| G-05 | NYSDEC Pacific salmon guidance                                      | https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/pacific-salmon-fishing | current                         | Genesee is popular salmon tributary; rain-dependent timing peaks mid-Oct.                                                                                        | Lakewide calendar refined conservatively                                                             |
| G-06 | NYSDEC Rochester Embayment aesthetics report                        | https://dec.ny.gov/sites/default/files/2024-06/rochesterembaymentaestehticsreport_final.pdf                                          | 2024 report                     | Lower Falls is first impassable barrier; Pacific salmon concentrate below it                                                                                     | Report focus is aesthetics/carcass management                                                        |
| G-07 | USGS Genesee at Rochester 04232000                                  | https://waterdata.usgs.gov/monitoring-location/USGS-04232000/                                                                        | probe 2026-08-31                | no current 00060/00065/00010; returned discharge observation is dated 2005-09-30                                                                                 | Discontinued and never presented as live                                                             |
| G-08 | USGS Ford Street Bridge 04231600                                    | https://waterdata.usgs.gov/monitoring-location/USGS-04231600/                                                                        | live probe 2026-08-31           | 15-minute flow/height/temp; recheck returned 694 CFS, 12.83 ft, 21.5°C                                                                                           | Accepted for labeled upstream-basin context only; all metrics excluded from corridor scoring across three falls |
| G-09 | City of Rochester Lower Falls Park                                  | https://www.cityofrochester.gov/locations/lower-gorge-genesee-natural-wonder-heart-city                                              | current                         | Lower gorge identity and Seth Green Fishing Access                                                                                                               | General park page does not replace regulation/PFR proof                                              |
| G-10 | NYSDEC 2023 Lake Ontario annual report, tributary survey tables 3-7 | https://dec.ny.gov/sites/default/files/2025-02/lakeontarioannualreport.pdf                                                           | 2022-23 survey; report 2024     | Brown Trout: 241 estimated Lower Genesee catch vs. 70 long-term mean; Steelhead: 2,202                                                                           | Survey estimates are not live abundance; low Brown Trout sample supports only a conservative profile |
| G-11 | NYSDEC Atlantic Salmon Fisheries Management Plan 2023-2026          | https://extapps.dec.ny.gov/docs/fish_marine_pdf/loatlanticsalmonplan.pdf                                                             | 2023-26                         | Select-tributary strategy and low overall abundance; consistent tributary fisheries named elsewhere do not establish Lower Genesee recurrence                    | Negative/contradiction search, not proof of absence                                                  |
| G-12 | NYSDEC Monroe County boat launches                                  | https://dec.ny.gov/things-to-do/boating/launch-sites/monroe-county                                                                   | current; checked 2026-08-31     | Port of Rochester Marina municipal hard-surface launch and coordinates                                                                                             | Boat access only; no bank/wading or navigability promise                                             |
| G-13 | Monroe County Ontario Beach Park                                    | https://www.monroecounty.gov/parks-ontariobeach                                                                                      | current; checked 2026-08-31     | Fishing is an allowed activity at the park/pier; current park hours                                                                                                 | Posted pier, weather, construction, and closure conditions control access                            |
| G-14 | NYSDEC 2026 regulations and Fish/Wildlife regulatory revisions      | https://dec.ny.gov/sites/default/files/2026-03/fishguide26.pdf ; https://dec.ny.gov/regulatory/regulations/proposed-emergency-recently-adopted-regulations/fish-wildlife-revisions | current; checked 2026-09-01 | Route 104-to-Lower Falls seasonal reach, hours/tackle rules; no active Fish and Wildlife emergency regulation listed | Same-day release check; users must still verify current rules and posted boundaries |

## 2. Identity and corridor

Canonical identity is the 6.5-mile Lower Genesee in Monroe County from Lake
Ontario at Charlotte through the Rochester lower gorge to the natural Lower
Falls above Driving Park Avenue. The upstream Genesee watershed, High Falls,
other tributaries, and canal reaches are excluded. Region is `great_lakes`;
timezone `America/New_York`.

## 3. Canonical reaches

| Reach                  | Boundaries                | Role         | Gauge | Decision                                      |
| ---------------------- | ------------------------- | ------------ | ----- | --------------------------------------------- |
| `lower_genesee_harbor` | Lake Ontario to Route 104 | lower/harbor | no    | Current official pier and launch access only  |
| `lower_genesee_gorge`  | Route 104 to Seth Green   | middle       | no    | Part of source-listed fishing reach           |
| `lower_genesee_falls`  | Seth Green to Lower Falls | terminal     | no    | Natural endpoint and concentration corridor   |

## 4. Barrier and passage inventory

| Barrier/control                    | Passage finding                                                           | Species decision                                           | Product treatment                                |
| ---------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Natural Lower Falls                | NYSDEC identifies first natural impassable barrier                        | Chinook/coho/Steelhead cannot extend above in this product | Exact endpoint; upstream gauges excluded         |
| Rochester navigation/urban channel | No material fish barrier documented below Lower Falls in reviewed sources | Mouth-to-falls chain supported                             | Does not imply shore access along whole corridor |

## 5. Species endpoints and passage chains

| Candidate                 | Chain/endpoint                                                                | Decision                                                                       |
| ------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Fall Chinook              | Lake Ontario → harbor/lower river → gorge → Lower Falls                       | concentrated 7/10 hidden profile                                               |
| Fall-entry Steelhead      | same chain/end                                                                | concentrated 7/10 hidden profile                                               |
| Fall coho                 | occurrence documented below falls, but current dependable run not established | no configured run; fail closed                                                 |
| Fall lake-run Brown Trout | same chain/end                                                                | concentrated 2/10 hidden profile; sparse but affirmative recurring opportunity |

## 6. Regulations

NYSDEC seasonal Lake Ontario tributary rules expressly name Route 104 upstream
to Lower Falls. The Seth Green PFR is a fishing easement, not a safety or
parking guarantee. Public copy links current rules and preserves seasonal hours,
steep-gorge hazards, posted access, and private-property limitations.

## 7. Source and capability audit

| Capability                        | Decision              | Exact limitation                                                                                    |
| --------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------- |
| Gauge Read                        | upstream context available | Current Ford Street flow/height/temperature display with exact upstream location; stale 04232000 omitted |
| Historical water-temperature norm | upstream context available | USGS Ford Street same-date statistics returned 15 historical years in the Aug. 31 probe; this is not a Lower Falls/gorge/harbor norm |
| Fish Counts                       | unavailable           | no official recurring facility observation process exists below the natural barrier                 |
| Fishing Shape                     | unavailable           | no corridor hydraulics; gorge/harbor effects not inferred                                           |
| Activity                          | weather-only, Limited | Lower Falls-area light/precipitation only; upstream gauges and air temperature contribute zero      |

## 8. Spot Finder

Accepted for the currently sourced Ontario Beach Park/Charlotte Pier and Port
of Rochester public launch (`lower`) plus Seth Green–Lower Falls Public Fishing
Area (`upper`, spanning the gorge and terminal reach). General trails,
overlooks, and hand launches are omitted without direct fishing proof. The east
harbor construction area and Summerville Pier remain excluded pending a current
unambiguous open-access source.

### Early approach and per-run phase plan

| Early approach label | Receiving-water relationship | Source/evidence IDs | Separate-rule limitation | Before Migration + Beginning decision |
| --- | --- | --- | --- | --- |
| Lake Ontario off Charlotte, Port of Rochester, and Genesee mouth | receiving lake/harbor to lower mainstem | G-01, G-02, foundation corridor | broad direction only; lake/harbor rules and access are separate | accepted throughout Before Migration and Beginning |

| Run | Plan version | Beginning | Building early | Building established | Building broad | Peak | Tapering | Ending | Evidence rationale |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chinook | `lower_genesee_fall_chinook-seasonal-zone-v3-2026-09-01` | harbor/lower | gorge | gorge | gorge + falls | all three | gorge + falls | gorge + falls | concentrated spawning corridor below natural Lower Falls; Building removes harbor/port geography |
| Steelhead | `lower_genesee_fall_steelhead-seasonal-zone-v3-2026-09-01` | harbor/lower | gorge | gorge | gorge + falls | all three | all three | all three | living fall-entry fish may reuse all accepted contexts after Peak, never during Building |
| Brown Trout | `lower_genesee_fall_brown_trout-seasonal-zone-v3-2026-09-01` | harbor/lower | gorge | gorge | gorge + falls | all three | gorge + falls | gorge + falls | limited repeat-spawner profile stays below natural Lower Falls; Building removes harbor/port geography |

## 9. Candidate species/run matrix

| Candidate run                      | Recurrence/opportunity                                                                              | Contradiction                                                                                        | Decision                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Fall Chinook                       | current major allocation and named destination fishery                                              | none material                                                                                        | hidden profile                                                     |
| Fall coho                          | historical stocking/occurrence in G-01                                                              | current strategy gives west-central/Genesee zero allocation and selected coho waters exclude Genesee | research unresolved; strays not erased, dependable run not claimed |
| Steelhead — fall entry             | current 35,000 allocation; big-river rank/catch evidence                                            | none material                                                                                        | hidden profile                                                     |
| Steelhead — spring entry/spawn     | lakewide separate March-April group                                                                 | `spring_warming` unimplemented                                                                       | engine-gated future profile; not merged                            |
| Lake-run Brown Trout — fall spawn  | 241 estimated 2022-23 catch, above 70 long-term mean; Rochester received 23,750 stocked Brown Trout | sparse direct scale; no basis to borrow Oak strength                                                 | hidden profile; concentrated 2/10                                  |
| Atlantic Salmon — tributary return | species occurs in Lake Ontario and select tributaries                                               | no current direct Lower Genesee recurrence/calendar evidence found                                   | research unresolved; no configured run                             |

## 10. Species/run records

| Run ID                           | Window (pre-run → tail) | Presence                                | Activity version                                                              |
| -------------------------------- | ----------------------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| `lower_genesee_fall_chinook`     | Aug 15 → Nov 22         | 7/10 concentrated; independent curve    | `lower_genesee_fall_chinook-weather-activity-v1-release`                 |
| `lower_genesee_fall_steelhead`   | Sep 20 → Dec 31         | 7/10 concentrated fall entry            | `lower_genesee_fall_steelhead-weather-activity-v4-stage-shape-release`   |
| `lower_genesee_fall_brown_trout` | Sep 5 → Dec 31          | 2/10 concentrated; repeat-spawner curve | `lower_genesee_fall_brown_trout-weather-activity-v3-stage-shape-release` |

All three expose Stage, Activity, and Seasonal Presence in hidden review.
Fishing Shape, Push, and Migration Timing are unavailable. Steelhead and Brown
Trout use a true 69 weather-only maximum because no representative measured
temperature exists; neither receives salmon mortality shaping or a
spring-completion claim.

| Run | Pre | Staging | Beginning | Build established / broad | Peak start /
center / end | Taper end | End / late / copy tail | | --- | --- | --- | --- |
--- | --- | --- | --- | --- | | Chinook | Aug 15 | Aug 25 | Sep 5-20 | Sep 21 /
Oct 1 | Oct 8 / Oct 15 / Oct 25 | Nov 8 | Nov 15 / Nov 22 / Nov 27 | |
Steelhead, fall entry | Sep 20 | Oct 1 | Oct 15-31 | Nov 1 / Nov 10 | Nov 15 /
Nov 25 / Dec 10 | Dec 20 | Dec 28 / Dec 31 / Jan 2 | | Brown Trout, fall | Sep 5
| Sep 20 | Oct 5-20 | Oct 21 / Nov 5 | Nov 10 / Nov 20 / Nov 30 | Dec 15 | Dec
25 / Dec 31 / Jan 5 |

### Activity tuning and fixed replay

| Stage      | Block                                 | Usable days | Samples | Result                                                                  |
| ---------- | ------------------------------------- | ----------: | ------: | ----------------------------------------------------------------------- |
| all stages | all four blocks, Chinook              |       1,710 |   6,840 | 100%; Peak mean 79.56; zero coded invariants                            |
| all stages | all four blocks, fall-entry Steelhead |       1,748 |   6,992 | 100%; repeat-spawner invariance and strict Peak-mean gate passed       |
| all stages | all four blocks, Brown Trout          |       1,957 |   7,828 | 100%; Peak mean 66.49; repeat-spawner and stage-shape invariants passed |

Mean daily Activity by Stage (2007-2025):

| Run         |   Pre | Beginning | Building |  Peak | Tapering | Ending | Post-run |
| ----------- | ----: | --------: | -------: | ----: | -------: | -----: | -------: |
| Chinook     | 68.75 |     69.70 |    77.70 | 79.56 |    71.45 |  58.26 |    45.38 |
| Steelhead   | 60.83 |     62.65 |    62.51 | 66.34 |    65.69 |  65.22 |    66.12 |
| Brown Trout | 61.05 |     60.82 |    62.56 | 66.49 |    64.46 |  64.36 |    64.65 |

| Iteration | Fields changed                                                    | Reason                                                             | Outcome                                          | Decision                   |
| --------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ | -------------------------- |
| 1         | rejected both Rochester stations                                  | both lie above impassable Lower Falls                              | weather-only 2007-25 replay                      | accepted for hidden review |
| 2         | Coho removed from target species/runs                             | current recurrence evidence fails dependable-run gate              | fail closed while retaining contradiction record | accepted                   |
| 3         | Steelhead Peak +2, Ending/Post -1; true max 69                    | preserve a modest historical fall crest without mortality shaping  | complete replay; Peak 66.34 highest              | accepted for hidden review |
| 4         | Brown Trout added; Peak +5, Taper -1, Ending/Post -2; true max 69 | affirmative but sparse recurring evidence; no measured temperature | complete replay; Peak 66.49 highest              | accepted for hidden review |

Artifacts:
`docs/audits/river-run-lower-genesee-{chinook,steelhead,brown-trout}-weather-activity-replay.json`;
each contains stage-by-block distributions and all invariant records.

## 11. Configuration reconciliation

`LOWER_GENESEE_RIVER_PROFILE` and three run profiles in
`config/onboarding/newYork.ts` reconcile corridor, natural endpoint, current
species truth, source rejection, every calendar boundary, strength,
distribution, Presence, Activity, and hidden audit state. Spot Finder consumes
the exact gorge/falls reach IDs. Coho and Atlantic Salmon are absent from
`targetSpecies` and code by design. Public audit gates are enabled for all three
released runs.

## 12. Acceptance and release record

| Gate                                                                   | Result                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Identity/barrier/regulations                                           | accepted for hidden implementation                                           |
| USGS live/context probes/source-reach audit                            | passed; Ford Street displays as upstream context and scores zero; stale 04232000 removed |
| Chinook replay and controlled Activity QA                              | passed, 100% coverage, zero coded invariants                                 |
| Steelhead/Brown replays                                                | 100% coverage; all coded invariants and strict Peak-highest mean gate passed |
| Coho/Atlantic truth gates                                              | failed closed for dependable current recurrence; no runs configured          |
| Shape/count capabilities                                               | Fishing Shape and counts remain explicit fail-closed; upstream temperature context is labeled |
| Seasonal Zone/Spot Finder                                              | three source-backed accesses across lower and upper sections; all active days checked |
| River-picker artwork                                                   | large lower-corridor illustration mapped to `lower_genesee`; UI coverage gate passed |
| Automated implementation gate                                         | 406 engine + 58 endpoint tests; 1,425 fixtures; UI, visual, type, packet, and 161-entry live Spot-source audits passed |
| Rendered owner acceptance                                              | accepted 2026-09-01                                                          |
| Public registry, migrations, deployment, production smoke, commit/push | promoted; migrations matched through `20260831120000`; function v36 ACTIVE; all 11 NY public snapshots passed; final commit/push follows |

## 13. Correction and learning ledger

| Date       | Finding                                                                   | Correction/safeguard                                                            |
| ---------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 2026-08-31 | Ford Street offers complete live metrics under the same river name        | Metrics display only as upstream-basin context across three falls and remain excluded from Activity/Fishing Shape |
| 2026-08-31 | Old PFR brochure documents coho while current strategy allocates none     | Preserved contradiction; no dependable-run profile                              |
| 2026-08-31 | Initial harbor omission was too broad                                     | Added only current official fishing/launch records at Ontario Beach and Port of Rochester; other general-access sites still fail closed |
| 2026-08-31 | Sparse Brown Trout occurrence could be erased or overstated               | Implemented independently at 2/10 concentrated; no Oak/Salmon strength borrowed |
| 2026-08-31 | Atlantic occurrence in the lake could be mistaken for a Lower Genesee run | Preserved as research-unresolved with no runtime profile                        |
| 2026-08-31 | River selector lacked intentional size artwork                         | Added the large lower-corridor illustration and a permanent UI coverage assertion |
| 2026-08-31 | Spot Finder needed pre-entry direction without turning harbor context into a fabricated spot | Added a non-access Lake Ontario/Charlotte/Port of Rochester orientation plus independent Chinook, Steelhead, and Brown Trout phase-reach plans; all plans remain below natural Lower Falls and unsupported coho stays absent |
| 2026-09-01 | V1 hid early direction before the narrower staging date | V2 shows the sourced approach throughout Before Migration and Beginning as broad fishing direction, never as verified access |
| 2026-09-01 | Building could retain Charlotte/Port/harbor geography | V3 universally removes every Beginning reach from all Building phases and shifts Lower Genesee recommendations into gorge/falls river water |
| 2026-09-01 | Owner accepted New York and authorized public/store release | Rechecked current 2026 NYSDEC regulations, promoted exact public registries and runtime allowlist, deployed function v36, and verified all 11 NY snapshots while Washington remained hidden |


## Phase 1 winter release · 2026-12-25

This entry supersedes the historical fall-only scope above. The owner directly authorized public release without an owner-review step. Configuration lives in `config/winterExpansion.ts` under the shared River Run engine. The public run ID is `lower_genesee_winter_steelhead` and the annual score window is Dec 29 – Feb 28.

Carry 91.25% of the existing 7/10 concentrated ceiling. Rochester weather supplies Activity. Ford Street above the falls cannot describe gorge conditions. Start in the gorge below Lower Falls. Check the Route 104 to Lower Falls restrictions and posted access. Each active phase retains the existing steelhead corridor. Fall remains the only scored report from the December 21 preview through the final fall day. The handoff occurs at local midnight.

Checked [DEC steelhead fisheries](https://extapps.dec.ny.gov/docs/fish_marine_pdf/glfishing.pdf) and [tributary restrictions](https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries). The calendar and strength are model estimates. Agency records support seasonal occurrence. Neither the dates nor the score grant access or establish a catch probability.

### Activity tuning and fixed replay

Air pattern 60%, light 40%. Maximum 64 today and 62 tomorrow. Confidence is Limited. Air cannot establish water temperature. No direct Push or comparative Migration Timing is scored. NOAA-capable clients show a modeled fresh flow rise separately from Activity. It says nothing about new fish.

| Stage | Block | Usable days | Samples | Min | p10 | Mean | Median | p90 | Max |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| beginning | early | 50 | 50 | 15 | 18 | 37.56 | 38 | 57 | 62 |
| beginning | middle | 50 | 50 | 13 | 18 | 36.92 | 35 | 56 | 62 |
| beginning | late | 50 | 50 | 12 | 18 | 37.14 | 39 | 56 | 62 |
| building | early | 190 | 190 | 10 | 14 | 27.67 | 22 | 51 | 59 |
| building | middle | 190 | 190 | 8 | 14 | 27.14 | 21 | 51 | 59 |
| building | late | 190 | 190 | 10 | 14 | 27.48 | 21 | 52 | 59 |
| peak | early | 50 | 50 | 12 | 15 | 28.24 | 24 | 51 | 57 |
| peak | middle | 50 | 50 | 13 | 14 | 27.92 | 24 | 49 | 57 |
| peak | late | 50 | 50 | 11 | 14 | 27.86 | 23 | 50 | 55 |
| tapering | early | 10 | 10 | 15 | 15 | 27 | 20 | 46 | 55 |
| tapering | middle | 10 | 10 | 15 | 15 | 27.4 | 20 | 50 | 55 |
| tapering | late | 10 | 10 | 15 | 15 | 27.7 | 20 | 51 | 52 |
| ending | early | 10 | 10 | 17 | 17 | 30 | 25 | 45 | 58 |
| ending | middle | 10 | 10 | 18 | 18 | 30.3 | 28 | 47 | 57 |
| ending | late | 10 | 10 | 18 | 18 | 30.6 | 26 | 47 | 58 |

| Iteration | Fields changed | Evidence and decision |
|---|---|---|
| Winter v1 | Calendar, source isolation, daylight response, corridor | 310 of 310 winter days scored. Five-season median 23. Retain the capped response after testing cold, mild, warming and abrupt swings. All replay invariants passed. |

[Full replay](../../../audits/river-run-lower-genesee-winter-steelhead-activity-replay.json) · [100 sampled dates](../../../audits/river-run-lower-genesee-winter-steelhead-review-100.csv) · [Phase record](../../../audits/river-run-winter-steelhead-expansion.md)

Recheck on a regulation change, changed access or barrier operation, loss of the scoped source, new adult-return data or altered client seasonal rendering. No schema or cron change.

### December 25, 2026 production check

Both legacy and current public catalogs list `lower_genesee_winter_steelhead`. Subscriber snapshots verified the public preview until December 29. The iOS and Android production update targets runtime 1.19. See the [release verification record](../../../audits/river-run-winter-steelhead-expansion.md#production-verification).
