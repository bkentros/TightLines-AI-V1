# River Run ungauged NOAA review

The expansion covers all six remaining River Run rivers whose supported fishing corridors lack a representative live flow gauge. The 25 fall and winter profiles share the Betsie Gauge Read and Fresh Push Watch. NOAA flow stays separate from Activity, Run Stage, Fish in the River, and Fishing Shape.

| River | Profiles | Model reaches in display order | Placement |
| --- | ---: | --- | --- |
| Bear Creek, MI | 4 | `12121764`, `12121770` | Bear Creek main channel from the Manistee confluence toward Coates Highway. [U.S. Fish & Wildlife Service access](https://www.fws.gov/rivers/guidance/river/bear) |
| Platte, MI | 4 | `12228521`, `12228493` | Lower main channel near El Dorado and the lower weir approach. The Honor gauge is above Platte Lake. [National Park Service access](https://www.nps.gov/places/000/el-dorado-platte-river-access.htm) |
| Root, WI | 6 | `12169285`, `12169283` | Downtown channel and the Lincoln Park reach. Horlick Dam and 60th Street readings remain upstream context. [Wisconsin DNR facility](https://dnr.wisconsin.gov/topic/Fishing/lakemichigan/ROOTRIVER) |
| Bois Brule, WI | 4 | `1797969`, `1798245`, `1798615` | Lower river, rapids around Highway 13, and the upper part of the fishing corridor upstream of County FF. [Wisconsin DNR lower-river map](https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LS_LowerBoisBruleRiverCreelSurvey2018.pdf#page=7) |
| Oak Orchard, NY | 4 | `15561175`, `15561181` | Main channel on either side of the Marsh Creek junction below Waterport Dam. NOAA labels both lines Unnamed Stream. The Bridges turbidity stays visible. Shelby and Kenyonville are upstream of the dam. [New York DEC fishing map](https://dec.ny.gov/sites/default/files/pfroakorchrv.pdf) |
| Lower Genesee, NY | 3 | `15537877`, `15537879` | Harbor approach from Turning Point and the gorge below Lower Falls. Ford Street readings remain upstream context. [City of Rochester reach reference](https://www.cityofrochester.gov/locations/turning-point-park) |

Reach placements were checked against the NOAA NWM v3 flowline geometry and the local landmarks above. Model segments can span access boundaries. Routed discharge does not resolve local lake backwater, height, temperature, or the timing of individual dam releases. [NOAA flowline service](https://maps.water.noaa.gov/server/rest/services/reference/static_nwm_flowlines/FeatureServer)

Gauge Read shows estimated CFS, data age, the 24-hour trend, and a monthly typical range for each reach. The ranges use the middle half of 2018–2022 modeled flows. Push thresholds use the 90th percentiles of positive 24-hour changes in CFS and percent. Adjacent months from the same reach supply more rise samples when the target month has fewer than 50. Values in the typical-flow range always use the target month. [NOAA retrospective archive](https://registry.opendata.aws/nwm-archive/)

Push Watch uses the Betsie four-hour checkpoints and 12- and 24-hour comparisons during each profile’s own monitoring dates. Fall rises can reach **Possible**. Winter holding shows **Fresh flow rise**. A missing input displays **No Read**. Gauge Read discards estimates older than six hours, and an open owner report checks for NOAA updates every 15 minutes. The history depends on NOAA’s available analysis cycles. [NOAA data services](https://api.water.noaa.gov/about/api)

## Verification

- Live checks on December 8, 2026 returned usable flow and trend for every configured reach and 115–116 recent analysis cycles per reach. Root fall brown trout showed **Possible** after a modeled rise from about 142 CFS to over 230 CFS over the preceding day. Bear Creek fall steelhead showed **Neutral**. The in-season reports had 23 completed history periods at the check. The pending period displayed **No Read**.
- The 2022 holdout replay used thresholds fitted to 2018–2021. It produced distinct fall events on 9 of the 13 added reaches. Neither Oak Orchard reach and two of the three Bois Brule reaches produced a fall event in that holdout. Both Platte reaches had zero winter events in that replay. The exercise measures how often the logic triggers on modeled hydrology. There is no continuous local gauge or fish-movement series establishing accuracy for these stretches.
- The snapshot tests covered all 25 expansion profiles, all four Betsie profiles, original payload equality for Activity and other scored primitives, and capability and owner access checks. The existing modeled-flow suite covers gaps, old data, forecast rejection, thresholds, sustained rises, and seasonal transitions.

## App Store compatibility

The public snapshot endpoint serves modeled reports when the client advertises `river-run-noaa-v1` and passes existing seasonal and account access checks. Older builds keep their previous reports. Accounts using the one-time free trial get the same report for the claimed refresh slot. The 15-minute foreground checks apply to subscribers and owner review. The owner-only Betsie capability continues to work for review clients built during the pilot.

The linked database and the repo agree through migration `20261202000000`. Running the linked migration dry run reported the database up to date. The NOAA rollout uses the existing report storage and entitlement checks.

River Run Edge Function v102 serves the compatible public client with JWT verification. A production subscriber smoke test returned usable NOAA flow and Push Watch for all 24 fall reports offered on December 8, 2026. All five winter profiles passed the production release-gate check and will open on their configured dates. Legacy clients retained their measured and seasonal payloads, and the subscriber account received HTTP 403 on the owner route.

The EAS store archive contains FinFindr 1.19 and the NOAA client capability. The generated iOS project targets iOS 16.4 or later under Expo SDK 57. The published 1.18 build lists iOS 15.1 as its minimum. [Expo SDK support matrix](https://docs.expo.dev/versions/latest/)

## December Steelhead handoff and official counts

Root River fall Steelhead originally used the fall taper cutoff of November 30, leaving December without a watch ahead of winter holding on January 1. The fall Steelhead watch now follows the existing fall report through December 31. Winter holding then uses its own flow-rise watch.

The same early cutoff affected 19 other fall reports. Across the 103-profile catalog, all 20 fall reports with a matching winter holding profile now watch through the final fall day. The paired routes cover 15 rivers. Measured and NOAA reads share the handoff cutoff. Fall reports without a winter handoff use their existing taper dates.

All eight configured count sources were checked on December 8. The app now reads the newest Tacoma report accordion, combines matching WDFW facility rows across pages, and isolates Coho from other species in the Winchester strata report. The Root facility's November 9 totals are final for fall. South Bend's November 23 counts and Winchester's November 20 observations remain the last published figures. The latest Bois Brule fall summary covers 2025. [Root River report](https://dnr.wisconsin.gov/topic/Fishing/lakemichigan/rootriverreport) · [South Bend fish ladder](https://www.in.gov/dnr/fish-and-wildlife/fishing/lake-michigan-fishing/south-bend-fish-ladder/) · [Winchester Dam counts](https://myodfw.com/winchester-dam-fish-counts) · [Bois Brule fishway reports](https://dnr.wisconsin.gov/topic/Fishing/lakesuperior/boisbrulefishing)
