# Oswego River — River Run onboarding dossier

**River ID:** `oswego`
**State:** `NY`
**Research cutoff:** 2026-09-02
**Status:** `released`
**Target gate:** `released`
**Public state:** Existing fall catalog live. The winter release record below supersedes earlier review notes.

## 1. Decisions and evidence ledger

Foundation/run truth `oswego-foundation-v2-owner-review`, reviewed 2026-09-02. Search covered DEC river/species/regulation/access and USGS current/history/remarks. Recheck emergency rules, Brookfield postings, PFD requirement, and gauge/canal operations before release.

| ID | Authority | URL | Facts/limitation |
| --- | --- | --- | --- |
| E-001 | NY DEC Oswego River | https://dec.ny.gov/places/oswego-river | Varick endpoint, four species, stocking, access, PFD/Leto limits |
| E-002 | DEC Pacific salmon | https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/pacific-salmon-fishing | Oswego hydropower-river timing; regional calibration |
| E-003 | DEC steelhead | https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/steelhead-fishing-lake-ontario-tributaries | fall entry/winter holding; no spring product |
| E-004 | DEC tributary rules | https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries | Utica–Varick special rules; recheck emergencies |
| E-005 | DEC launches | https://dec.ny.gov/things-to-do/boating/launch-sites/oswego-county | Wright's Landing and Oswego launch; no blanket shore access |
| E-006 | City of Oswego waterfront facilities | https://www.oswegony.gov/departments/marina_waterfront.php | Oswego River Walk East and West are maintained public fishing walkways | Hydropower, mandatory-PFD, and posted boundaries still control |
| E-007 | USGS 04249000 | https://waterdata.usgs.gov/monitoring-location/04249000/ | flow/height/history; canal/power/backwater limitations |

### Delivery contract

Hidden IDs are `oswego` plus `oswego_fall_chinook`, `oswego_fall_coho`, `oswego_fall_steelhead`, `oswego_fall_brown_trout`. Capability `fall-2026-owner-review-v1` defaults deny including admins. Static config and bundled picker/art/Spot Finder/Seasonal Zone are required; no migration/cron. Only hidden `river-run` deployment is authorized; no public enable, build, store submission, or OTA.

## 2. Identity, corridor, reaches, barrier, and candidates

Only Lake Ontario mouth to downstream Varick Street Dam is modeled, about 1.2 miles, `America/New_York`; the upstream 23-mile navigation system is excluded.

| Reach | Boundaries | Decision |
| --- | --- | --- |
| `oswego_lower_harbor` | mouth–Utica Street | entry/lower; Lock 7 context |
| `oswego_terminal_tailwater` | Utica–Varick Dam | terminal; special rules/hydropower safety |

Lock 7 is the station name; Varick Dam is the endpoint, not a synonym. Include Chinook, coho, fall-entry steelhead, and lake-run brown based on direct DEC evidence. Leto Island is never represented as dam access.

## 3. Capability audit

| Capability | Decision | Limitation |
| --- | --- | --- |
| Gauge Read | live flow CFS/height ft at 04249000 | canal excluded; power operations/backwater |
| Water temperature | unavailable | invalid sentinel after 2024; zero weight/no temp cap |
| Historical temperature | available as archival context | 5,002 approved daily means, 2010-12-17–2024-10-06; invalid sentinel excluded; calendar-date ±3-day averages only, never current/scored |
| Fish Counts | unavailable | no adult counter was found below Varick; annual stocking totals are releases, not returning-adult counts |
| Fishing Shape | available, Limited | 2012-2025, 2,337 days; 1090/1880/10000/13100/15100 CFS |
| Activity | hydraulic-only, Limited confidence | .30 light/0 temp/.60 river/.10 weather; historical temperature cannot affect it |
| Migration Timing / Push | unavailable | no passage/movement claim |

Positive-rise p50/p75/p90 are 470/1160/2130 CFS and 10.8/30.5/68.6%. Missing weather has no score. Omitted canal flow and operations appear in all scope copy; Fishing Shape is not total flow or safety.

## 4. Run records and Seasonal Zone

| Run | Dates: pre, staging, start, beginning end, established/broad, peak start/day/end, taper, end, late, post-copy | Presence/lifecycle |
| --- | --- | --- |
| Chinook | 08-10,08-20,09-01,09-12,09-13/09-20,09-22/10-01/10-15,10-25,11-01,11-10,11-20 | sectional 8; semelparous |
| Coho | 08-15,08-25,09-05,09-15,09-16/09-24,09-25/10-05/10-15,10-25,11-01,11-10,11-20 | sectional 6; semelparous; DEC hydropower-river salmon window |
| Steelhead | 09-01,09-10,09-20,10-05,10-06/10-18,10-25/11-10/11-30,12-20,01-10,01-31,02-15 | sectional 7; living fall entry/holding |
| Brown trout | 09-15,10-01,10-15,10-31,11-01/11-10,11-15/11-25/12-10,12-20,12-31,01-15,01-31 | sectional 6; repeat spawner; DEC says entry follows salmon |

Early approach is Lake Ontario/harbor/mouth. Salmon and brown use a two-reach spawner plan; living steelhead retains both reaches late. Every run has independent timing, curve, Activity version, lifecycle semantics, and disabled public audit.

## 5. Spot Finder

Lower: Wright's Landing municipal boat launch only—no shore-fishing permission is inferred. Terminal: west-side Linear Park shore/platform access, the separately documented Oswego River Walk East, and the municipal hard-surface Oswego launch near Lock O8. Government sources were verified through 2026-09-08. Records preserve launch/fee, mandatory-PFD, hydropower, Leto Island, navigation, and non-blanket-access cautions. Informal east-bank locations remain excluded; only the city-documented River Walk East is retained.

## 6. Reconciliation and acceptance

`config/onboarding/fall2026.ts`, Seasonal Zone, Spot Finder, artwork, and picker reconcile exact IDs. Incompatible clients omit Oswego and cannot fetch its draft snapshot. No database change is required. Hidden rendered review is ready; acceptance/public release remain ungranted.

### Owner-review digest

Four independently timed runs. Activity is explicitly Limited and hydraulic-only; Fishing Shape is deliberately Limited. Gauge Read now shows historical-temperature context but no live temperature; no fish counter exists below Varick. Review the short corridor, Varick endpoint, Lock 7/canal exclusion, operational fluctuations, special-rule reach, and PFD/access copy.

## 2. Identity and corridor
The short mouth-to-Varick corridor, upstream-system exclusion, timezone, weather point, and two reaches are approved above.

## 4. Barrier and passage inventory
Varick Dam is impassable and the endpoint. Lock 7 is the gauge name, not a substituted barrier name; Brookfield postings control safety/access.

## 5. Species endpoints and passage chains
All four species use mouth → lower harbor → terminal tailwater → downstream Varick face. No upstream passage is claimed.

## 6. Regulations
Current New York tributary rules, Utica-to-Varick seasonal restrictions, emergency changes, mandatory PFD, and hydropower postings govern.

## 7. Source and capability audit
USGS 04249000 hydraulics are primary-scored but Limited. The discontinued approved temperature archive supplies only a dated historical average; invalid sentinels are rejected and temperature remains zero-weight/no-cap in Activity. Counts are unavailable.

## 8. Spot Finder
| Early approach label | Receiving-water relationship | Source/evidence IDs | Separate-rule limitation | Before Migration + Beginning decision |
| --- | --- | --- | --- | --- |
| Lake Ontario, Oswego Harbor, mouth | receiving-water approach | E-001,E-005 | lake/navigation rules differ | approach only before migration; lower at Beginning |

| Run | Plan version | Beginning | Building early | Building established | Building broad | Peak | Tapering | Ending | Evidence rationale |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chinook | v1 | lower | terminal | terminal | terminal | both | terminal | terminal | Varick endpoint |
| Coho | v1 | lower | terminal | terminal | terminal | both | terminal | terminal | independent calendar |
| Steelhead | v1 | lower | terminal | terminal | terminal | both | both | both | living entry/holding |
| Brown | v1 | lower | terminal | terminal | terminal | both | terminal | terminal | repeat spawner |

## 9. Candidate species/run matrix
All four are directly supported by DEC evidence and kept distinct by independent calendars and lifecycle semantics.

## 10. Species/run records
Four records reconcile dates, presence, lifecycle, hydraulic-only Activity, Limited Fishing Shape, geography, and unavailable fields.

### Activity tuning and fixed replay
Fixed 2012–2025 replay. Current measured hydraulics are required by the minimum input contract; temperature is zero-weight and missing weather has no score.

| Stage | Block | Usable days | Samples | Min | p10 | Mean | Median | p90 | Max | Label shares | Cap/confidence notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| All | all blocks | replay artifact | replay artifact | artifact | artifact | artifact | artifact | artifact | artifact | artifact | Limited/lifecycle caps enforced |

| Iteration | Fields changed | Evidence/product reason | Predicted effect | Full replay artifact | Actual delta/invariants | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| v1 | zero-temp hydraulics, scope, bands | USGS audit/remarks | prevent total-flow inference | onboarding replay | no temp/movement leakage | owner-review candidate |

## 11. Configuration reconciliation
Config, isolation, art, picker, Seasonal Zone, Spot Finder, and IDs reconcile; no database work exists.

## 12. Acceptance and release record
Hidden rendered review only. Acceptance, public authorization, and mobile release actions are not granted.

## 13. Correction and learning ledger
Shortened corridor; separated Lock 7/Varick; excluded invalid live temperature while adding approved historical context; aligned coho to DEC's hydropower salmon window and moved brown entry earlier behind salmon; exposed canal/backwater/power limits; removed Leto Island access; removed cross-river fallback copy so every stage names only Oswego reaches.

**Contradiction search completed by/date:** Codex / 2026-09-02
**Independent falsification review by/date:** source-class, run-calendar, counter, temperature-history, and access audit / 2026-09-02


## Phase 1 winter release · 2026-12-25

This entry supersedes the historical fall-only scope above. The owner directly authorized public release without an owner-review step. Configuration lives in `config/winterExpansion.ts` under the shared River Run engine. The public run ID is `oswego_winter_steelhead` and the annual score window is Jan 11 – Feb 28.

Carry 19.5% of the existing 7/10 sectional ceiling. The final active score is 14/100. The original curve declines to 15% of maximum, then holds. Keep this conservative lower bound until local winter adult observations support a revision. Lock 7 discharge (04249000) and local air represent a short regulated corridor with lake backwater. Favor the tailwater while respecting Utica Street to Varick Dam rules, PFD requirements, power operations and the Leto boundary. Temperature triggers remain disabled. Each active phase retains the existing steelhead corridor. Fall remains the only scored report from the December 21 preview through the final fall day. The handoff occurs at local midnight.

Checked [DEC steelhead fisheries](https://extapps.dec.ny.gov/docs/fish_marine_pdf/glfishing.pdf) and [tributary restrictions](https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries). The calendar and strength are model estimates. Agency records support seasonal occurrence. Neither the dates nor the score grant access or establish a catch probability.

### Activity tuning and fixed replay

Air pattern 50%, discharge 25%, light 25%. Maximum 69. Confidence is Limited. Air cannot establish water temperature. No direct Push or comparative Migration Timing is scored.

| Stage | Block | Usable days | Samples | Min | p10 | Mean | Median | p90 | Max |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| beginning | early | 45 | 45 | 12 | 14 | 29.67 | 23 | 53 | 57 |
| beginning | middle | 45 | 45 | 12 | 14 | 29.56 | 23 | 52 | 57 |
| beginning | late | 45 | 45 | 12 | 15 | 29.53 | 22 | 53 | 57 |
| building | early | 130 | 130 | 13 | 17 | 29.03 | 23 | 52 | 62 |
| building | middle | 130 | 130 | 13 | 15 | 28.68 | 23 | 51 | 62 |
| building | late | 130 | 130 | 13 | 17 | 28.92 | 23 | 51 | 61 |
| peak | early | 50 | 50 | 7 | 17 | 34.52 | 26 | 58 | 63 |
| peak | middle | 50 | 50 | 7 | 16 | 34.06 | 26 | 57 | 63 |
| peak | late | 50 | 50 | 7 | 17 | 34.28 | 26 | 57 | 63 |
| tapering | early | 10 | 10 | 7 | 7 | 27.6 | 24 | 55 | 58 |
| tapering | middle | 10 | 10 | 7 | 7 | 27.2 | 24 | 52 | 58 |
| tapering | late | 10 | 10 | 7 | 7 | 27.9 | 24 | 58 | 58 |
| ending | early | 10 | 10 | 14 | 14 | 34.3 | 29 | 56 | 61 |
| ending | middle | 10 | 10 | 14 | 14 | 34.4 | 29 | 56 | 61 |
| ending | late | 10 | 10 | 14 | 14 | 34.7 | 29 | 56 | 61 |

| Iteration | Fields changed | Evidence and decision |
|---|---|---|
| Winter v1 | Calendar, source isolation, daylight response, corridor | 245 of 245 winter days scored. Five-season median 24. Retain the capped response after testing cold, mild, warming and abrupt swings. All replay invariants passed. |

[Full replay](../../../audits/river-run-oswego-winter-steelhead-activity-replay.json) · [100 sampled dates](../../../audits/river-run-oswego-winter-steelhead-review-100.csv) · [Phase record](../../../audits/river-run-winter-steelhead-expansion.md)

Recheck on a regulation change, changed access or barrier operation, loss of the scoped source, new adult-return data or altered client seasonal rendering. No schema or cron change.

### December 25, 2026 production check

Both legacy and current public catalogs list `oswego_winter_steelhead`. Subscriber snapshots verified the public preview until January 11. The iOS and Android production update targets runtime 1.19. See the [release verification record](../../../audits/river-run-winter-steelhead-expansion.md#production-verification).
