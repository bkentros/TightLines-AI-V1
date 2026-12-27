# Phase 2 offline audit

Each sequence shows baseline → Phase 1 → Phase 2. Good includes Prime. These are model outputs on archived weather. The two elevation views reuse the same dates.

## Archive elevation

| Reports | Count | Mean /10 | Good or better | Prime |
|---|---:|---:|---:|---:|
| All dates | 4896 | 5.26 → 4.82 → 4.86 | 894 → 357 → 373 | 47 → 9 → 10 |
| December–February | 3258 | 5.26 → 4.65 → 4.71 | 628 → 143 → 151 | 39 → 4 → 4 |
| Winter high ≤32°F | 1268 | 4.44 → 4.14 → 4.17 | 16 → 0 → 0 | 2 → 0 → 0 |
| Winter lake/pond | 1629 | 5.29 → 4.63 → 4.62 | 350 → 82 → 70 | 27 → 4 → 4 |
| Winter river | 1629 | 5.23 → 4.68 → 4.80 | 278 → 61 → 81 | 12 → 0 → 0 |
| Month 11 | 540 | 5.26 → 5.20 → 5.20 | 70 → 65 → 66 | 0 → 0 → 0 |
| Month 12 | 1116 | 5.51 → 4.86 → 4.93 | 262 → 85 → 83 | 20 → 3 → 3 |
| Month 01 | 1116 | 4.99 → 4.38 → 4.43 | 132 → 0 → 4 | 2 → 0 → 0 |
| Month 02 | 1026 | 5.29 → 4.72 → 4.77 | 234 → 58 → 64 | 17 → 1 → 1 |
| Month 03 | 558 | 5.27 → 5.07 → 5.09 | 105 → 62 → 69 | 1 → 0 → 0 |
| Month 04 | 540 | 5.20 → 5.18 → 5.18 | 91 → 87 → 87 | 7 → 5 → 6 |
| Traverse City winter | 362 | 5.45 → 4.88 → 4.94 | 77 → 16 → 18 | 11 → 1 → 1 |
| Duluth winter | 362 | 5.08 → 4.57 → 4.62 | 59 → 0 → 3 | 1 → 0 → 0 |
| Burlington winter | 362 | 4.68 → 4.43 → 4.45 | 20 → 0 → 0 | 0 → 0 → 0 |
| Des Moines winter | 362 | 5.59 → 5.04 → 5.09 | 113 → 46 → 42 | 15 → 1 → 1 |
| Boulder winter | 362 | 5.47 → 4.83 → 4.91 | 95 → 30 → 31 | 1 → 0 → 0 |
| Spokane winter | 362 | 5.84 → 5.14 → 5.22 | 94 → 20 → 22 | 1 → 0 → 0 |
| Anchorage winter | 362 | 5.43 → 4.35 → 4.44 | 89 → 0 → 0 | 5 → 0 → 0 |
| Dillon winter | 362 | 4.60 → 3.67 → 3.76 | 9 → 0 → 0 | 0 → 0 → 0 |
| Lincoln winter | 362 | 5.23 → 4.94 → 4.97 | 72 → 31 → 35 | 5 → 2 → 2 |

All dates included 12,512 matched Tackle Box requests and 816 missing in all three versions. Compared with baseline, 798 activity levels changed, 965 requests changed at least one pick and 648 changed the lead lure or fly. Compared with Phase 1, 1,172 requests changed picks.

December–February included 8,326 matched Tackle Box requests and 543 missing in all three versions. Compared with baseline, 751 activity levels changed, 595 requests changed at least one pick and 415 changed the lead lure or fly. Compared with Phase 1, 696 requests changed picks.

| Example | Water | Baseline | Phase 1 | Phase 2 |
|---|---|---:|---:|---:|
| Traverse City 2023-12-26 | lake_pond | 8.7 | 8.7 | 8.7 |
| Traverse City 2023-12-26 | river | 7.8 | 7.8 | 7.8 |
| Traverse City 2024-02-07 | lake_pond | 9.8 | 6.2 | 6.2 |
| Traverse City 2024-02-07 | river | 9.0 | 6.2 | 7.0 |
| Anchorage 2025-02-16 | lake_pond | 8.4 | 4.8 | 4.8 |
| Anchorage 2025-02-16 | river | 7.5 | 4.8 | 5.2 |

## Elevation omitted

| Reports | Count | Mean /10 | Good or better | Prime |
|---|---:|---:|---:|---:|
| All dates | 4896 | 5.20 → 4.82 → 4.86 | 888 → 357 → 373 | 47 → 9 → 10 |
| December–February | 3258 | 5.19 → 4.66 → 4.71 | 622 → 143 → 151 | 39 → 4 → 4 |
| Winter high ≤32°F | 1268 | 4.39 → 4.15 → 4.17 | 16 → 0 → 0 | 2 → 0 → 0 |
| Winter lake/pond | 1629 | 5.21 → 4.62 → 4.62 | 346 → 82 → 70 | 27 → 4 → 4 |
| Winter river | 1629 | 5.18 → 4.69 → 4.80 | 276 → 61 → 81 | 12 → 0 → 0 |

All dates included 13,328 matched Tackle Box requests and 0 missing in all three versions. Compared with baseline, 852 activity levels changed, 965 requests changed at least one pick and 648 changed the lead lure or fly. Compared with Phase 1, 1,172 requests changed picks.

December–February included 8,869 matched Tackle Box requests and 0 missing in all three versions. Compared with baseline, 793 activity levels changed, 595 requests changed at least one pick and 415 changed the lead lure or fly. Compared with Phase 1, 696 requests changed picks.

## Niles sensor sensitivity check

The same simulated January weather was used for all 100 archived water pairs. There was no prior reading. These are controlled estimates, not historical catch results.

| Group | Cases | Air only | With water | Maximum with water |
|---|---:|---:|---:|---:|
| All | 100 | 8.50 | 6.58 | 8.3 |
| Water ≤33.5°F | 24 | 8.50 | 5.85 | 5.9 |
| Discharge >5,100 cfs | 16 | 8.50 | 4.90 | 5.3 |
