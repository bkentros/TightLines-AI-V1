# Daily Picks pool audit

Baseline is commit `e3383f6b`. The revised engine uses qualifying pools and seeded draws. The test matrix covers largemouth bass, smallmouth bass, northern pike, and river trout across **1,104 exact seasonal rows**, **18 regions**, **12 months**, all three clarity settings, both goals, six seeds, and both sets. Each version generated **79,488 matrix plans**, **13,248 stress plans**, and **7,104 plans routed by archived coordinates**, for **99,840 plans per version**.

The matrix uses archived weather from a regional reference site for each row, with proxy sites for regions without a matching archive location. The historical replay uses four dates per month at 15 sites reaching 13 actual routed regions. Stress profiles combine cold air, hot windy conditions, and a steep cold front. Shares represent this balanced test mix. Catch outcomes were outside the audit.

## Coverage, variety, and fit

| Measure | Baseline | Revised |
|---|---:|---:|
| Matrix Changeups with all four IDs fresh | 27,530 / 39,744 (69.3%) | 39,744 / 39,744 (100.0%) |
| Archived Changeups with all four IDs fresh | 2,689 / 3,552 (75.7%) | 3,552 / 3,552 (100.0%) |
| Stress Changeups with all four IDs fresh | 4,598 / 6,624 (69.4%) | 6,624 / 6,624 (100.0%) |
| Consecutive lead repeats with weather held fixed across rotating seeds | 14,081 / 19,872 (70.9%) | 4,074 / 19,872 (20.5%) |
| Longest repeat streak in a ten-draw trial | 10 | 9 |
| Lead and backup share a presentation, matrix | 8,351 / 158,976 (5.3%) | 568 / 158,976 (0.4%) |
| Lead and backup share a family, matrix | 0 / 158,976 (0.0%) | 474 / 158,976 (0.3%) |
| Cold-air picks at bottom or mid-depth and slow or medium | 87,273 / 88,704 (98.4%) | 88,436 / 88,704 (99.7%) |
| Surface pike picks on days with a high of at least 86°F | 377 / 5,184 (7.3%) | 188 / 5,184 (3.6%) |
| Lead matches the selected clarity tag | 137,388 / 158,976 (86.4%) | 140,407 / 158,976 (88.3%) |
| All Purpose lead carries a reliable or versatile tag | 77,300 / 79,488 (97.2%) | 74,290 / 79,488 (93.5%) |
| Big Fish lead carries a trophy-upside tag | 57,979 / 79,488 (72.9%) | 54,731 / 79,488 (68.9%) |

Cold-air counts use days with mean air temperature at or below 42°F. The revised matrix, stress, and routed runs had zero generation errors, duplicate IDs within a plan, or species, water-type, and surface-gate violations. The smallest revised pool contained five lures or four flies. Fresh Changeup IDs take priority when the available families are limited.

## Controlled weather and calendar changes

| Probe | Baseline lead presentation changed | Revised lead presentation changed |
|---|---:|---:|
| Month rollover, with weather and seed fixed | 543 / 1,104 (49.2%) | 11 / 1,104 (1.0%) |
| Wind from 13.9 to 14.1 mph | 359 / 1,104 (32.5%) | 0 / 1,104 (0.0%) |
| Mean air temperature from 50.0 to 50.2°F | 28 / 1,104 (2.5%) | 30 / 1,104 (2.7%) |
| Mean air temperature from 57 to 42°F with recent daily means near 56°F | 390 / 1,104 (35.3%) | 811 / 1,104 (73.5%) |
| Wind from 4 to 17 mph with stable 62°F air | 834 / 1,104 (75.5%) | 647 / 1,104 (58.6%) |
| Wind from 4 to 17 mph with archived temperatures | 785 / 1,104 (71.1%) | 280 / 1,104 (25.4%) |

On the mild wind probe, wind-tagged leads rose from 757 / 2,208 (34.3%) to 1,180 / 2,208 (53.4%). On the cold-front probe, slow or medium bottom and mid-depth leads rose from 1,979 / 2,208 (89.6%) to 2,208 / 2,208 (100.0%).

## Most frequent selections

Shares include lead and backup slots from both sets and both goals. Each species and gear has its own denominator.

| Species | Baseline lures | Revised lures | Baseline flies | Revised flies |
|---|---|---|---|---|
| Largemouth bass | Compact Flipping Jig 9.5%, Texas-Rigged Craw 8.5%, Magnum Jerkbait 7.2% | Compact Flipping Jig 10.3%, Spinnerbait 9.8%, Suspending Jerkbait 9.0%, Blade Bait 7.8%, Paddle-Tail Swimbait 6.3% | Dungeon Streamer 10.0%, Rabbit-Strip Leech 9.7%, Crawfish Fly 9.6% | Woolly Bugger 12.6%, Articulated Baitfish 11.8%, Baitfish Slider 9.9%, Crawfish Fly 9.3%, Rabbit-Strip Leech 9.3% |
| Smallmouth bass | Big Tube Jig 9.9%, Ned Rig 8.7%, Suspending Jerkbait 6.5% | Big Tube Jig 8.6%, Suspending Jerkbait 8.3%, Ned Rig 8.1%, Drop-Shot Minnow 7.4%, Blade Bait 7.2% | Crawfish Fly 11.5%, Woolly Bugger 8.2%, Dungeon Streamer 7.7% | Articulated Baitfish 12.5%, Woolly Bugger 11.2%, Crawfish Fly 9.3%, Rabbit-Strip Leech 8.3%, Crawfish Streamer 8.0% |
| Northern pike | Heavy Paddle-Tail Swimbait 13.0%, Blade Bait 11.9%, Oversized Spinnerbait 10.9% | Large Paddle-Tail Swimbait 20.8%, Heavy Paddle-Tail Swimbait 17.3%, Large Jerkbait 16.7%, Casting Spoon 9.5%, Blade Bait 9.0% | Rabbit-Strip Leech 26.4%, Bunny Streamer 10.9%, Articulated Baitfish 9.2% | Rabbit-Strip Leech 20.5%, Bunny Streamer 19.8%, Big Articulated Streamer 18.0%, Articulated Baitfish 15.2%, Flash Fly 5.5% |
| River trout | Casting Spoon 20.4%, Blade Bait 17.8%, Suspending Jerkbait 17.3% | Suspending Jerkbait 22.2%, Hair Jig 21.6%, Ned Rig 18.6%, Casting Spoon 17.1%, Drop-Shot Minnow 7.5% | Woolly Bugger 11.8%, Rabbit-Strip Leech 11.5%, Sculpzilla 9.5% | Rabbit-Strip Leech 14.9%, Articulated Baitfish 13.4%, Sculpzilla 11.6%, Woolly Bugger 10.5%, Sculpin Streamer 10.2% |

| Species | Revised lead lures | Revised lead flies |
|---|---|---|
| Largemouth bass | Compact Flipping Jig 12.8%, Spinnerbait 9.7%, Suspending Jerkbait 8.2%, Blade Bait 6.4% | Articulated Baitfish 13.6%, Woolly Bugger 12.0%, Game Changer 11.5%, Rabbit-Strip Leech 10.7% |
| Smallmouth bass | Big Tube Jig 10.9%, Ned Rig 9.5%, Suspending Jerkbait 8.3%, Paddle-Tail Swimbait 7.2% | Articulated Baitfish 15.2%, Woolly Bugger 11.0%, Crawfish Fly 9.6%, Rabbit-Strip Leech 8.8% |
| Northern pike | Heavy Paddle-Tail Swimbait 17.7%, Large Paddle-Tail Swimbait 17.6%, Large Jerkbait 16.9%, Casting Spoon 9.9% | Bunny Streamer 21.5%, Big Articulated Streamer 19.3%, Rabbit-Strip Leech 18.5%, Articulated Baitfish 14.8% |
| River trout | Suspending Jerkbait 22.0%, Hair Jig 21.2%, Casting Spoon 18.9%, Ned Rig 16.8% | Rabbit-Strip Leech 18.3%, Articulated Baitfish 16.2%, Sculpzilla 14.7%, Sculpin Streamer 12.2% |

Trout lures and pike flies remain the most concentrated categories in the revised sample. Pike flies had the largest reduction in peak combined-slot share. The full replay JSON contains distributions by species, region, month, water type, and slot.

## Artwork and verification

- All 48 lure IDs and 32 fly IDs resolve to distinct, bundled artwork. The QA command validated 85 asset hashes and 850 fit cases across card sizes. Both sets use the same top and backup card components. Artwork was also reviewed visually at large and compact card proportions. Native simulator verification was unavailable.
- The 336 recommender and edge tests passed. The app TypeScript check and seasonal CSV consistency check passed.
- Run the [replay command](../recommender-daily-picks-maintenance.md#audit-commands) to regenerate the full comparison. The archive is the [frozen 2025 weather capture](todays-bite-weather-refinement/README.md).

## Follow-up on clarity and fishing goals

The follow-up replay compares commit `81b31467` with the tuned pools using the same 99,840 plans per version. This time clarity tags were read from each version's own catalog. The rates include Set A and Changeup.

| Measure | First pool release | Follow-up |
|---|---:|---:|
| Murky trout lead lure has a murky-water suitability tag | 42.5% | 100.0% |
| Murky trout lead uses an inline spinner, casting spoon, or blade bait | 33.1% | 46.4% |
| Pike Catch Fish lead uses a trophy-tagged profile | 67.3% | 45.2% |
| Pike Catch Fish lead uses a reliable or versatile profile | 70.4% | 77.1% |
| Pike Personal Best lead uses a trophy-tagged profile | 97.2% | 97.0% |
| Pike lead matches the selected clarity tag | 81.8% | 84.5% |
| Largemouth Personal Best lead uses a trophy-tagged profile | 66.3% | 80.5% |
| Trout Personal Best lead uses a trophy-tagged profile or includes explicit size guidance | 44.4% | 82.2% |

Trophy-tagged trout picks alone decreased from 44.4% to 37.7%. The other 44.4% of leads give instructions for fishing a larger profile with eligible tackle already in the catalog. This combined metric measures the plan shown to the angler.

All 49,920 tested Changeups retained four fresh IDs. There were zero generation errors or eligibility violations. Across all cold-air scenarios, slow or medium presentations in the bottom or mid-water column stayed above 99.6% in both versions. The cold-front probe still changed a lead presentation in 69.0% of cases, down from 73.5%. The 0.2 mph wind probe changed no lead presentations in either version. The highest single trout lure share moved from 22.2% to 23.0%.

## Topwater and wind follow-up

The follow-up compared the same current pools before and after tightening wind eligibility. The full replay used 99,840 plans per version. A separate controlled wind replay used matched trips from Appalachia, Florida, the Great Lakes and Upper Midwest, and the Northeast. Both goals and sets were included. Wind values were held steady through the modeled fishing hours.

| Test | Before | After |
|---|---:|---:|
| Plans with a surface pick at 4 mph | 651 / 2,208 | 661 / 2,208 |
| Plans with a surface pick at 13 mph | 437 / 2,208 | 155 / 2,208 |
| Plans with a surface pick at 16 mph | 382 / 2,208 | 0 / 2,208 |
| Plans with a surface pick at 18 mph | 97 / 2,208 | 0 / 2,208 |
| Florida March and April plans with a surface pick at 4 mph | 23 / 64 | 24 / 64 |
| Archived-weather plans with two surface picks on the same gear side in the controlled sample | 83 / 2,208 | 0 / 2,208 |

In the full seasonal matrix the share of **all pick slots** occupied by surface tackle was 9.5% for largemouth, 5.6% for smallmouth, 2.0% for pike, and 0.6% for river trout after tuning. Northern February had zero true surface selections across 7,776 tested pick slots in the northern region slice. River trout's surface options were occasional floating plugs and mouse patterns. The same plan can still contain one surface lure and one surface fly when conditions support both.

All 49,920 Changeups again offered four fresh IDs. The full replay recorded zero generation errors or eligibility violations. The 340 recommender and edge tests passed.

## Topwater lead and backup windows

The hourly follow-up adds 35,328 controlled plans per version to the 99,840-plan matrix, history, and stress replay. The eight controlled cases cover all 1,104 species, region, month, and water-type rows, both goals, and both recommendation sets.

A surface lead requires a qualifying hour with low light, suitable wind and gusts, and thermal support at the same time. A suitable calm hour with weaker light can qualify for the backup slot. Daily-only weather can support a conditional backup. The app shows the local hour when hourly evidence supports a pick. The season remains a prerequisite for both slots.

| Controlled case | Before lead picks | Revised lead picks | Revised backup picks |
|---|---:|---:|---:|
| Calm and low light in the same hour | 954 | 947 | 648 |
| Calm bright midday | 162 | 0 | 578 |
| Calm and low light occur at different hours | 170 | 0 | 578 |
| Sustained 17 mph wind | 0 | 0 | 0 |
| Gusts of 27 mph with lighter sustained wind | 954 | 0 | 0 |
| Storms span the low-light hours | 653 | 0 | 763 |
| Sharp cold front | 0 | 0 | 0 |
| Daily weather without usable hourly evidence | 954 | 0 | 763 |

The storm scenario deliberately leaves a separate calm midday outside the storm hours. That window can still support a backup. Every revised surface lead included a local time window, and no controlled plan paired two surface picks on the same gear side. In the seasonal matrix, surface tackle occupied 11.2% of largemouth slots, 7.0% of smallmouth slots, 2.5% of pike slots, and 0.9% of river trout slots. The northern February slice again had zero surface picks.

All 49,920 Changeups in the matrix, historical, and stress replay retained four fresh IDs. The replay recorded zero generation errors or eligibility violations. All 609 Daily Picks, shared weather engine, and recommender edge tests passed.

## Largemouth clear and murky lineup follow-up

The comparison held forecast, location, date, goal, and user seed fixed across 4,608 clear-versus-murky largemouth trips. It covered all 384 largemouth seasonal rows, both goals, six seeds, and the lead and backup lures from both sets. Separate database sessions already retained each clarity setting. Reusing the same final draw across both settings could still repeat the lineup when eligible presentations overlapped.

| Measure | Before | Revised |
|---|---:|---:|
| Both lure pairs matched across clarity, regardless of order within each pair | 120 / 4,608 | 2 / 4,608 |
| All four lure IDs matched across clarity, regardless of set or order | 140 / 4,608 | 3 / 4,608 |
| December Catch Fish trips with all four IDs matching | 15 / 192 | 0 / 192 |
| December Personal Best trips with all four IDs matching | 13 / 192 | 2 / 192 |
| Murky lead lure carries the vibration tag | 48.3% | 62.2% |
| Murky lead lure carries the murky-water suitability tag | 94.8% | 99.9% |

Cold-weather depth and pace held for all 4,032 sampled cold lead-lure slots. No sampled Changeup repeated a lure from its first set, and no sampled plan paired two surface options on one gear side. The selection version can now refresh a saved plan without changing its session key or restoring a spent Changeup.
