import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  riverRunRiverChoices,
  riverRunStateChoices,
} from "../lib/riverRunCatalogSelection";
import type { RiverRunCatalogResponse } from "../lib/riverRunContracts";
import { migrationStageDescription } from "../lib/riverRunStageDescription";
import type { RiverAccessSection } from "../lib/riverRunSpotFinder";
import {
  resolveRiverSpotFinderRecommendedSections,
  RIVER_ACCESS_GENERAL_WARNING,
  RIVER_RUN_SPOT_FINDERS,
  riverAccessSectionLabel,
  riverRunSpotFinderForRiver,
} from "../lib/riverRunSpotFinder";
import { RIVER_RUN_CONFIGURATION_DOCUMENTS } from "../supabase/functions/_shared/riverRunEngine/config/catalog";
import { RIVER_RUN_DRAFT_CONFIGURATION_DOCUMENTS } from "../supabase/functions/_shared/riverRunEngine/config/onboarding/index";
import { resolveSeasonalZone } from "../supabase/functions/_shared/riverRunEngine/presentation/seasonalZone";
import { resolveRunStage } from "../supabase/functions/_shared/riverRunEngine/scoring/runStage";
import { scoreFishInRiver } from "../supabase/functions/_shared/riverRunEngine/scoring/fishInRiver";

const ALL_CONFIGURATION_DOCUMENTS = [
  ...RIVER_RUN_CONFIGURATION_DOCUMENTS,
  ...RIVER_RUN_DRAFT_CONFIGURATION_DOCUMENTS,
];
const FULL_YEAR_REPLAY_DATES = Array.from({ length: 365 }, (_, offset) => {
  const date = new Date(Date.UTC(2026, 0, 1 + offset));
  return date.toISOString().slice(0, 10);
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const riverRunScreen = readFileSync(resolve(root, "app/river-run.tsx"), "utf8");
const stageDescriptionSource = readFileSync(
  resolve(root, "lib/riverRunStageDescription.ts"),
  "utf8",
);
const catalogSelection = readFileSync(
  resolve(root, "lib/riverRunCatalogSelection.ts"),
  "utf8",
);
const speciesImages = readFileSync(
  resolve(root, "lib/riverRunSpeciesImages.ts"),
  "utf8",
);
const riverImages = readFileSync(
  resolve(root, "lib/riverRunChoiceImages.ts"),
  "utf8",
);
const riverRunVisualSources = [
  "lib/riverRunVisuals.ts",
  "components/river-run/RiverRunVisual.tsx",
].map((path) => readFileSync(resolve(root, path), "utf8")).join("\n");
const packageJson = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
) as { scripts?: Record<string, string> };

const prohibitedRuntimePatterns: Array<[RegExp, string]> = [
  [/riverRunReviewFixtures/, "generated River Run fixture imports"],
  [/EXPO_PUBLIC_RIVER_RUN_REVIEW_MODE/, "the River Run review-mode flag"],
  [/\bReviewControl\b/, "the internal review console"],
  [/\bScenario Fixtures?\b/i, "scenario-fixture UI copy"],
  [/\bOwner Review\b/i, "owner-review UI copy"],
  [/\bAudit Only\b/i, "audit-only UI copy"],
  [/\bPrimitive or Test Area\b/i, "test-area UI copy"],
  [/\bDevelopment Review\b/i, "development-review UI copy"],
  [/\bPushHistoryDropdown\b/, "the retired Push-history control"],
];

for (const [pattern, label] of prohibitedRuntimePatterns) {
  assert.doesNotMatch(
    riverRunScreen,
    pattern,
    `Release River Migration UI must not contain ${label}`,
  );
}

for (
  const [pattern, label] of [
    [/"run_timing"/, "the retired Migration Timing visual kind"],
    [/\bTimingArt\b/, "the retired Migration Timing artwork"],
    [/\bPushArt\b/, "the retired Push artwork"],
  ] as Array<[RegExp, string]>
) {
  assert.doesNotMatch(
    riverRunVisualSources,
    pattern,
    `Release River Migration visuals must not contain ${label}`,
  );
}

assert.match(
  riverRunScreen,
  /ownerReviewMode\s*=\s*isAdminEmail\(user\?\.email\)/,
  "Draft River Migration access must be restricted to the configured admin account",
);
assert.match(
  catalogSelection,
  /lake_run_brown_trout[^\n]*Lake-run Browns/,
  "Lake-run Browns must be registered in the species picker",
);
const manisteeBrownCatalog = {
  states: [{
    state: "MI",
    displayName: "Michigan",
    rivers: [{
      riverId: "big_manistee",
      displayName: "Big Manistee River",
      runs: [{
        runId: "big_manistee_fall_brown_trout",
        displayName: "Fall Migratory Brown Trout",
        species: "lake_run_brown_trout",
        season: "fall",
        supportStatus: "beta",
      }],
    }],
  }],
} as RiverRunCatalogResponse;
const manisteeBrownChoices = riverRunRiverChoices(
  manisteeBrownCatalog,
  "MI",
  "fall",
  "lake_run_brown_trout",
);
assert.equal(manisteeBrownChoices.length, 9);

const newMichiganRiverCatalog = {
  states: [{
    state: "MI",
    displayName: "Michigan",
    rivers: [
      {
        riverId: "bear_creek_manistee",
        displayName: "Bear Creek (Manistee)",
        runs: [{
          runId: "bear_creek_manistee_fall_chinook",
          displayName: "Fall Chinook",
          species: "chinook_salmon",
          season: "fall",
          supportStatus: "beta",
        }],
      },
      {
        riverId: "rogue_mi",
        displayName: "Rogue River",
        runs: [{
          runId: "rogue_mi_fall_chinook",
          displayName: "Fall Chinook",
          species: "chinook_salmon",
          season: "fall",
          supportStatus: "beta",
        }],
      },
    ],
  }],
} as RiverRunCatalogResponse;
const newMichiganRiverChoices = riverRunRiverChoices(
  newMichiganRiverCatalog,
  "MI",
  "fall",
  "chinook_salmon",
);
assert.equal(
  newMichiganRiverChoices.at(-1)?.id,
  "au_sable",
  "Au Sable must remain the final Michigan river while it is Coming later",
);
assert.equal(
  newMichiganRiverChoices.at(-1)?.disabled,
  true,
  "Au Sable must remain disabled while it is Coming later",
);

const midwestReviewCatalog = {
  states: [
    {
      state: "IN",
      displayName: "Indiana",
      rivers: [
        { riverId: "st_joseph", displayName: "St. Joseph River", runs: [] },
        {
          riverId: "trail_creek",
          displayName: "Trail Creek",
          runs: [{
            runId: "trail_creek_fall_chinook",
            displayName: "Fall Chinook",
            species: "chinook_salmon",
            season: "fall",
            supportStatus: "beta",
          }],
        },
      ],
    },
    {
      state: "WI",
      displayName: "Wisconsin",
      rivers: [{
        riverId: "kewaunee_river",
        displayName: "Kewaunee River",
        runs: [{
          runId: "kewaunee_river_fall_brown_trout",
          displayName: "Fall Lake-run Brown Trout",
          species: "lake_run_brown_trout",
          season: "fall",
          supportStatus: "beta",
        }],
      }],
    },
  ],
} as RiverRunCatalogResponse;
assert.deepEqual(
  riverRunRiverChoices(midwestReviewCatalog, "IN", "fall", "chinook_salmon")
    .filter((choice) => !choice.disabled).map((choice) => choice.id),
  ["trail_creek"],
  "Admin review catalog must expose Trail Creek in the Indiana picker",
);
assert.deepEqual(
  riverRunRiverChoices(
    midwestReviewCatalog,
    "WI",
    "fall",
    "lake_run_brown_trout",
  ).map((choice) => choice.id),
  ["kewaunee_river"],
  "Admin review catalog must expose Kewaunee in the Wisconsin picker",
);
assert.equal(
  manisteeBrownChoices.find((choice) => choice.id === "big_manistee")
    ?.disabled,
  undefined,
  "Big Manistee must be selectable for Michigan Fall Migratory Brown Trout",
);
assert(
  manisteeBrownChoices.filter((choice) => choice.id !== "big_manistee")
    .every((choice) => choice.disabled),
  "Every other Michigan river must remain visible but disabled for Migratory Brown Trout",
);
assert.match(
  speciesImages,
  /lake_run_brown_trout[^\n]*migratory_brown_trout\.png/,
  "Migratory Brown Trout must use its distinct app asset",
);
for (
  const [species, scale] of [
    ["lake_run_brown_trout", "1"],
    ["chinook_salmon", "2"],
    ["coho_salmon", "2.04"],
    ["steelhead", "1.51"],
    ["atlantic_salmon", "1.5"],
  ]
) {
  assert.match(
    speciesImages,
    new RegExp(`${species}: ${scale.replace(".", "\\.")}`),
    `${species} must retain its transparent-canvas-normalized hero scale`,
  );
}
assert.match(
  riverRunScreen,
  /transform: \[\{ scale: speciesHeroScale \}\]/,
  "Every report hero must apply its transparent-canvas-normalized fish scale",
);

const stateLabelCatalog = {
  states: ["MI", "WI", "IN"].map((state) => ({
    state,
    displayName: state,
    rivers: [{
      riverId: `test_${state.toLowerCase()}`,
      displayName: "Test River",
      runs: [{
        runId: `test_${state.toLowerCase()}_fall_chinook`,
        displayName: "Fall Chinook",
        species: "chinook_salmon",
        season: "fall",
        supportStatus: "beta",
      }],
    }],
  })),
} as RiverRunCatalogResponse;
assert.deepEqual(
  riverRunStateChoices(stateLabelCatalog).map(({ id, label }) => [id, label]),
  [
    ["MI", "Michigan"],
    ["WI", "Wisconsin"],
    ["IN", "Indiana"],
    ["WA", "Washington"],
    ["NY", "New York"],
    ["OR", "Oregon"],
    ["OH", "Ohio"],
  ],
  "State picker must use full customer-facing names even when the API returns codes as display names",
);
for (
  const [riverId, expectedSize] of [
    ["milwaukee", "large"],
    ["sheboygan", "medium"],
    ["root", "medium"],
    ["bois_brule", "small"],
    ["green", "medium"],
    ["puyallup", "large"],
    ["cowlitz", "large"],
    ["salmon_ny", "medium"],
    ["oak_orchard", "small"],
    ["lower_genesee", "large"],
    ["bear_creek_manistee", "small"],
    ["rogue_mi", "medium"],
  ]
) {
  assert.match(
    riverImages,
    new RegExp(`${riverId}: \\"${expectedSize}\\"`),
    `${riverId} must use ${expectedSize} river-picker artwork`,
  );
}
assert.deepEqual(
  Object.fromEntries(
    ["milwaukee", "sheboygan", "root", "bois_brule"].map((riverId) => [
      riverId,
      RIVER_RUN_SPOT_FINDERS[riverId].sections.map((section) => ({
        label: `${
          riverAccessSectionLabel(section.position)
        } · ${section.rangeLabel}`,
        spots: section.spots.length,
      })),
    ]),
  ),
  {
    milwaukee: [
      {
        label: "Lower Run Section · Lake Michigan to North Avenue",
        spots: 1,
      },
      {
        label: "Middle Run Section · North Avenue to Kletzsch Park",
        spots: 8,
      },
      {
        label: "Upper Run Section · Kletzsch Park to Bridge Street Dam",
        spots: 4,
      },
    ],
    sheboygan: [
      {
        label: "Lower Run Section · Lake Michigan to Kiwanis Park",
        spots: 1,
      },
      { label: "Middle Run Section · Kiwanis Park to I-43", spots: 3 },
      { label: "Upper Run Section · I-43 to Waelderhaus Dam", spots: 1 },
    ],
    root: [
      {
        label: "Lower Run Section · Lake Michigan to 6th Street",
        spots: 1,
      },
      { label: "Middle Run Section · 6th Street to Island Park", spots: 2 },
      {
        label: "Upper Run Section · Island Park to Steelhead Facility",
        spots: 1,
      },
    ],
    bois_brule: [
      {
        label: "Lower Run Section · Lake Superior to Fishway Refuge",
        spots: 11,
      },
      {
        label: "Middle Run Section · Fishway Refuge to County Highway FF",
        spots: 3,
      },
      {
        label: "Upper Run Section · County Highway FF to Highway 2",
        spots: 7,
      },
    ],
  },
  "Wisconsin Spot Finder inventories must retain their audited corridor sections and counts",
);
assert.match(
  riverRunScreen,
  /ownerReviewMode[\s\S]*?fetchRiverRunOwnerReviewCatalog\(\)[\s\S]*?: fetchRiverRunCatalog\(\)/,
  "Admins must receive the protected review catalog while customers retain the public catalog",
);
assert.match(
  riverRunScreen,
  /ownerReviewMode[\s\S]*?fetchRiverRunOwnerReviewSnapshot[\s\S]*?: fetchRiverRunSnapshot/,
  "Admins must receive protected draft snapshots while customers retain public snapshots",
);
assert.match(
  riverRunScreen,
  /const resultSnapshot = snapshot;/,
  "Rendered reports must come only from the public snapshot state",
);
assert.match(
  riverRunScreen,
  /const primitiveTabStickyIndex = 2 \+\s*\(resultSnapshot\?\.fishCounts \? 1 : 0\) \+\s*\(resultSpotFinder \? 1 : 0\);/,
  "The production sticky-header index must account for Gauge Read and conditional Fish Counts and Spot Finder cards",
);
assert.match(
  riverRunScreen,
  /<LiveRiverConditionsCard[\s\S]*?<FishCountsCard[\s\S]*?<SpotFinderCard[\s\S]*?<PrimitiveTabBar/,
  "Fish Counts and Spot Finder must render below Gauge Read and above the River Run tabs",
);
assert.match(
  riverRunScreen,
  /const returnToRiverSelection = useCallback\(\(\) => \{\s*hapticSelection\(\);\s*clearReport\(\);\s*setWizardStep\(4\);/,
  "Leaving a report returns to its river list with the current selection",
);
assert.match(
  riverRunScreen,
  /const returnHome[\s\S]*?setWizardStep\(1\);\s*setSelectedState\(null\);\s*setSelectedSeason\(null\);\s*setSelectedSpecies\(null\);\s*setSelectedRiverId\(null\);[\s\S]*?router\.dismissTo\("\/\(tabs\)"\);/,
  "Home discards the report and resets the wizard to State",
);
assert.match(
  riverRunScreen,
  /const handleBack[\s\S]*?screenState === "result"[\s\S]*?returnToRiverSelection\(\)[\s\S]*?setWizardStep\(\(current\) => \(current - 1\) as WizardStep\)/,
  "Back moves from report to river, then species, season, and state",
);
assert.match(
  riverRunScreen,
  /onBack=\{handleBack\}[\s\S]*?backLabel=\{screenState === "result" \? "RIVERS" : "BACK"\}[\s\S]*?<HeaderHomeButton onPress=\{returnHome\}/,
  "The report header exposes separate Rivers and Home actions",
);
assert.match(
  riverRunScreen,
  /OFFICIAL FACILITY REPORT[\s\S]*?PRELIMINARY · SOURCE MAY REVISE[\s\S]*?no current numerical count for this species[\s\S]*?Source checked[\s\S]*?OPEN OFFICIAL SOURCE/,
  "Fish Counts must preserve facility provenance, revision status, fail-closed copy, and an official-source link",
);
assert.match(
  riverRunScreen,
  /function FishCountsCard[\s\S]*?useState\(false\)[\s\S]*?accessibilityState=\{\{ expanded: open \}\}[\s\S]*?open\s*\?\s*\([\s\S]*?styles\.fishCountsContent/,
  "Fish Counts must remain a compact, collapsed-by-default disclosure card",
);
assert.match(
  riverRunScreen,
  /counts\.adultTotal != null \|\| counts\.jackTotal != null[\s\S]*?ADULTS[\s\S]*?JACKS/,
  "Fish Counts must hide adult/jack breakdowns when a source publishes only an undivided species total",
);
assert.match(
  riverRunScreen,
  /Official report issued \$\{reportDateLabel\}[\s\S]*?Facility observations through \$\{dateLabel\}/,
  "Fish Counts must distinguish the source publication date from the facility observation-through date",
);
assert.match(
  riverRunScreen,
  /<View style=\{styles\.snapshotResultStack\}>[\s\S]*?<SnapshotView[\s\S]*?<FeedbackCard/,
  "The completed read and coverage-request card must share an explicitly spaced stack",
);
assert.match(
  riverRunScreen,
  /snapshotResultStack:\s*\{\s*gap:\s*16\s*\}/,
  "Safety and coverage request cards must retain a full 16-point visual gap",
);
assert.match(
  riverRunScreen,
  /<SpotFinderCard[\s\S]*?runStage=\{resultSnapshot\?\.runStage\}/,
  "Spot Finder must receive the snapshot's structured Migration Stage",
);
assert.equal(
  (riverRunScreen.match(/tabTitle:\s*"/g) ?? []).length,
  4,
  "River Run must define exactly four possible public read tabs",
);
assert.match(
  riverRunScreen,
  /id:\s*"push"[\s\S]*?tabTitle:\s*"PUSH"[\s\S]*?cardTitle:\s*"Fresh Push Watch"/,
  "Push Watch must be the fourth public read tab",
);
assert.match(
  riverRunScreen,
  /snapshot\.push\.model\s*===\s*"direct_event_state"\s*\|\|\s*snapshot\.modeledConditions[\s\S]*?PRIMITIVE_TABS\.filter\(\(tab\)\s*=>\s*tab\.id\s*!==\s*"push"\)/,
  "Push Watch requires a direct-event model or the scoped NOAA pilot payload",
);
assert.match(
  riverRunVisualSources,
  /PUSH_FOUR[\s\S]*?Neutral[\s\S]*?Possible[\s\S]*?Elevated[\s\S]*?Strong/,
  "Push Watch must retain its positive-only Neutral-to-Strong order",
);
assert.doesNotMatch(riverRunScreen, /<ModeledReachRows\b/);
assert.match(riverRunScreen, /liveMetricGrid[\s\S]*?<LiveMetricTile/);
assert.match(
  riverRunScreen,
  /modeledConditions\.pushHistory[\s\S]*?<PushHistoryStrip/,
);
assert.match(
  riverRunScreen,
  /<RiverRunVisual kind=\{visualKind\} primitive=\{primitive\} \/>/,
);
assert.match(
  riverRunScreen,
  /ESTIMATED FRESH-PUSH SIGNAL[\s\S]*?recent measured flow and\/or water[\s\S]*?does not confirm fish arrived/,
  "Push Watch must permanently explain its estimate and limitations",
);
assert.match(
  riverRunScreen,
  /visualKind === "run_stage"[\s\S]*?EXPECTED SEASONAL TIMING[\s\S]*?researched seasonal cycle[\s\S]*?not a[\s\S]*?live reading of fish movement, location, or abundance/,
  "Migration Stage must permanently explain its seasonal basis and limitations",
);
assert.match(
  riverRunScreen,
  /visualKind === "fish_in_river"[\s\S]*?RELATIVE SEASONAL PRESENCE[\s\S]*?species’ own peak on this river[\s\S]*?not a fish count[\s\S]*?live movement signal/,
  "Seasonal Presence must permanently explain its relative basis and limitations",
);
assert.match(
  riverRunScreen,
  /4-DAY PUSH HISTORY[\s\S]*?OLDEST → MOST RECENT[\s\S]*?24 four-hour periods spanning the last 4 days, in local river time[\s\S]*?latest is on the right/,
  "Push history must state its chronology unambiguously",
);
assert.match(
  riverRunScreen,
  /normalizePushHistoryWindow\(read\)[\s\S]*?formatPushHistoryDate\(window\.startDate\)[\s\S]*?formatPushHistoryTime\(window\.startTime\)[\s\S]*?formatPushHistoryTime\(window\.endTime\)[\s\S]*?status[\s\S]*?LATEST/,
  "Push history blocks must show the period's date, full time range, status, and latest marker",
);
assert.match(
  riverRunScreen,
  /const startHour = \(endHour - 4 \+ 24\) % 24[\s\S]*?shiftPushHistoryDate\(read\.localDate, -1\)/,
  "Push history must normalize legacy response windows to trailing four-hour local periods with midnight rollover",
);
assert.match(
  riverRunScreen,
  /const suffix = hour < 12 \? "AM" : "PM"/,
  "Push history must render AM/PM instead of 24-hour time",
);
assert.match(
  riverRunScreen,
  /fishingShape=\{resultSnapshot\?\.fishability\}[\s\S]*?FISHING SHAPE/,
  "Calibrated presentation workability must appear as Fishing Shape inside Gauge Read",
);
assert.match(
  riverRunScreen,
  /FISHING_SHAPE_METER[\s\S]*?Poor[\s\S]*?Tough[\s\S]*?Fishable[\s\S]*?Good[\s\S]*?Excellent/,
  "Fishing Shape must retain the canonical red-to-green five-state order",
);
assert.match(
  riverRunScreen,
  /findIndex\(\(stop\)[\s\S]*?stop\.label\.toLowerCase\(\)[\s\S]*?label\.trim\(\)\.toLowerCase\(\)/,
  "The Fishing Shape meter selection must come from the displayed label",
);
assert.doesNotMatch(
  riverRunScreen,
  /Presentation conditions for the represented gauge reach · not fish abundance/,
  "Fishing Shape must not retain the explanatory sentence below its rating",
);
assert.doesNotMatch(
  riverRunScreen,
  /tabTitle:\s*"FISHABILITY"|cardTitle:\s*"Fishability"|\/ 04/,
  "Fishability must not remain a standalone fourth read",
);
for (
  const retiredPublicSurface of [
    "WHERE TO START",
    "WHY THIS READ",
    "GUIDE&apos;S READ",
  ]
) {
  assert.doesNotMatch(
    riverRunScreen,
    new RegExp(retiredPublicSurface),
    `${retiredPublicSurface} must not remain in the public River Run UI`,
  );
}
assert.doesNotMatch(
  riverRunScreen,
  /SEASONAL ZONE|Calendar-based orientation · not a live location report|Seasonal timing and broad river orientation/,
  "Stage must not duplicate the section guidance owned by Spot Finder",
);
assert.match(
  riverRunScreen,
  /Seasonal timing context · not live movement or a fish-location report/,
  "Stage must describe timing only",
);
assert.doesNotMatch(
  riverRunScreen,
  /maps\.apple\.com|google\.com\/maps\/dir|OPEN APPLE MAPS|OPEN GOOGLE MAPS|PIN BEING VERIFIED|VERIFIED ENTRANCE COORDINATE|spotFinderDirections|spotFinderModal/,
  "Spot Finder must not expose navigation pins, directions, or pin-verification states",
);
assert.match(
  riverRunScreen,
  /spotOpen[\s\S]*?VIEW OFFICIAL SOURCE[\s\S]*?spot\.sourceLocator[\s\S]*?spot\.sourceLabel[\s\S]*?spot\.verifiedOn/,
  "Every expanded Spot Finder access must retain its official source, locator guidance, identity and verification date",
);
assert.match(
  riverRunScreen,
  /seasonalZone=\{resultSnapshot\?\.seasonalZone\}[\s\S]*?resolveRiverSpotFinderRecommendedSections\(finder, seasonalZone\)[\s\S]*?RECOMMENDED[\s\S]*?OTHER RIVER ACCESS/,
  "Spot Finder must consume the engine's seasonal-zone reach IDs while retaining other river access",
);
assert.match(
  riverRunScreen,
  /Broad starting areas—not a live fish-location report/,
  "Spot Finder recommendations must retain their broad seasonal limitation",
);
assert.match(
  riverRunScreen,
  /WINTER CORRIDOR[\s\S]*?Best measured start:[\s\S]*?Every audited section remains viable winter water[\s\S]*?winterGuidance\.activityScopeCopy[\s\S]*?BEST MEASURED START[\s\S]*?ALSO VIABLE WINTER WATER/,
  "Winter Spot Finder must separate measured starting water from the rest of the viable corridor and disclose Activity scope",
);
assert.match(
  riverRunScreen,
  /Sections describe the supported migration corridor, not the\s+entire river\. \{finder\.orientationNote\}/,
  "Spot Finder must distinguish run-corridor position from whole-river geography",
);
assert.match(
  riverRunScreen,
  /NO IN-RIVER SECTION RECOMMENDATION[\s\S]*?Use the early-season direction above[\s\S]*?Dependable in-river migration is not active/,
  "Spot Finder must distinguish pre-run approach direction from an active in-river recommendation",
);
assert.match(
  riverRunScreen,
  /RECOMMENDED EARLY AREA[\s\S]*?BEFORE MIGRATION PICK[\s\S]*?seasonalZone\.earlyApproach\.label[\s\S]*?broad area to consider before dependable in-river migration[\s\S]*?not a verified access point or live fish-location report/,
  "Spot Finder must style audited Before Migration direction as a recommended broad-area pick",
);
assert.match(
  riverRunScreen,
  /ONLY IF FISH ARE PRESENT[\s\S]*?not whether fish are in[\s\S]*?how many are present[\s\S]*?chance of catching one/,
  "Activity must prominently state that it is conditional on fish already being present",
);
assert.match(
  stageDescriptionSource,
  /dependable migration window is opening[\s\S]*?strongest portion of the migration window[\s\S]*?migration window is approaching its end/,
  "Stage must retain concise phase interpretation beyond the phase label",
);
assert.match(
  riverRunScreen,
  /spotFinderSectionToggle[\s\S]*?accessibilityState=\{\{ expanded: sectionOpen \}\}[\s\S]*?spotFinderAccessToggle[\s\S]*?accessibilityState=\{\{ expanded: spotOpen \}\}/,
  "Spot Finder sections and access details must use accessible progressive disclosure",
);
assert.match(
  riverRunScreen,
  /const \[expandedSectionIds, setExpandedSectionIds\] = useState<string\[\]>\(\[\]\)/,
  "Spot Finder sections must start collapsed",
);
assert.doesNotMatch(
  riverRunScreen,
  /recommendedSections\.slice\(0,\s*1\)/,
  "Spot Finder must not automatically expand the first recommended section",
);
assert.match(
  riverRunScreen,
  /onPress=\{\(\) => \{\s*hapticSelection\(\);\s*setExpandedSectionIds\(\[\]\);\s*setExpandedSpotIds\(\[\]\);[\s\S]*?setOpen\(\(current\) => !current\)/,
  "Closing and reopening Spot Finder must restore its collapsed section state",
);
assert.match(
  riverRunScreen,
  /spotFinderSectionRecommended:[\s\S]*?borderLeftWidth:\s*5[\s\S]*?spotFinderRecommendedBadge:[\s\S]*?backgroundColor:\s*"#167B78"/,
  "Recommended sections must retain a strong rail and filled status badge",
);
assert.match(
  riverRunScreen,
  /spotFinderOtherSectionGroup:[\s\S]*?borderTopWidth:\s*1[\s\S]*?spotFinderAccessList:[\s\S]*?gap:\s*8[\s\S]*?spotFinderAccessRow:[\s\S]*?borderWidth:\s*1/,
  "Other sections and expanded access rows must remain visually separated",
);
assert.match(
  riverRunScreen,
  /section\.spots\.length === 1[\s\S]*?ACCESS POINT[\s\S]*?ACCESS POINTS/,
  "Section counts must identify access points instead of showing an unexplained number",
);
assert.doesNotMatch(
  riverRunScreen,
  /spotFinderSectionFilters|activeSectionId|spotFinderListViewport|nestedScrollEnabled/,
  "Spot Finder must not restore the dense filter and nested-scroll interface",
);
assert.doesNotMatch(
  riverRunScreen,
  /SOURCE LISTED|WHERE THE SOURCE EXPLAINS IT|VIEW LOCATION SOURCE/,
  "Spot Finder must not repeat retired source and location labels on every access row",
);
assert.doesNotMatch(
  riverRunScreen,
  /spotFinderSpotName}[\s\S]{0,80}numberOfLines|spotFinderCautionText}[\s\S]{0,80}numberOfLines/,
  "Spot Finder must not visually truncate access names or material cautions",
);
assert.match(
  riverRunScreen,
  /numberOfLines=\{step === 4 \? 2 : 1\}/,
  "River choices must allow a second line so distinguishing names such as Mainstem remain visible",
);
assert.match(
  RIVER_ACCESS_GENERAL_WARNING,
  /listed access name does not guarantee legal parking, safe wading, open roads or permission to cross neighboring land/,
  "Spot Finder must distinguish a listed access name from parking, wading, road and property permission",
);

const riverCoordinateBounds: Record<
  string,
  { minLat: number; maxLat: number; minLon: number; maxLon: number }
> = {
  pere_marquette: {
    minLat: 43.8,
    maxLat: 44.02,
    minLon: -86.5,
    maxLon: -85.75,
  },
  betsie: { minLat: 44.55, maxLat: 44.66, minLon: -86.22, maxLon: -86.04 },
  big_manistee: { minLat: 44.15, maxLat: 44.4, minLon: -86.4, maxLon: -85.8 },
  muskegon: { minLat: 43.2, maxLat: 43.5, minLon: -86.25, maxLon: -85.6 },
  st_joseph: { minLat: 41.7, maxLat: 42.2, minLon: -86.6, maxLon: -86.2 },
  grand: { minLat: 42.6, maxLat: 43.2, minLon: -86.3, maxLon: -84.4 },
  white: { minLat: 43.35, maxLat: 43.65, minLon: -86.45, maxLon: -85.9 },
  green: { minLat: 47.1, maxLat: 47.7, minLon: -122.5, maxLon: -121.8 },
  puyallup: { minLat: 47.05, maxLat: 47.35, minLon: -122.5, maxLon: -122.1 },
  cowlitz: { minLat: 46.05, maxLat: 46.6, minLon: -123.05, maxLon: -122.5 },
  umpqua_mainstem: {
    minLat: 43.2,
    maxLat: 43.75,
    minLon: -124.25,
    maxLon: -123.4,
  },
  north_umpqua: {
    minLat: 43.2,
    maxLat: 43.4,
    minLon: -123.5,
    maxLon: -122.4,
  },
};

for (
  const riverId of [
    "pere_marquette",
    "betsie",
    "big_manistee",
    "muskegon",
    "st_joseph",
    "grand",
    "white",
    "milwaukee",
    "sheboygan",
    "root",
    "bois_brule",
    "green",
    "puyallup",
    "cowlitz",
    "bear_creek_manistee",
    "rogue_mi",
    "umpqua_mainstem",
    "north_umpqua",
  ]
) {
  const finder = RIVER_RUN_SPOT_FINDERS[riverId];
  assert(finder, `${riverId} must have a Spot Finder inventory`);
  assert(finder.sections.length > 0, `${riverId} must have access sections`);
  assert(
    finder.sections.every((section) => section.spots.length > 0),
    `${riverId} Spot Finder sections must not be empty`,
  );
  for (const spot of finder.sections.flatMap((section) => section.spots)) {
    assert(
      spot.sourceUrl.startsWith("https://"),
      `${spot.id} needs an official HTTPS source`,
    );
    assert.match(
      spot.verifiedOn,
      /^\d{4}-\d{2}-\d{2}$/,
      `${spot.id} needs a verification date`,
    );
    assert(
      spot.sourceLocator.trim().length >= 24,
      `${spot.id} needs a useful source-location explanation`,
    );
    assert.notEqual(
      spot.sourceUrl,
      "https://www.michigan.gov/dnr/things-to-do/boating",
      `${spot.id} must open the actual DNR facility finder, not its introductory page`,
    );
    assert.notEqual(
      spot.sourceUrl,
      "https://www.fs.usda.gov/r09/huron-manistee/recreation",
      `${spot.id} must open an individual Forest Service access page`,
    );
    assert(
      [
        "cms3.revize.com",
        "experience.arcgis.com",
        "miottawa.org",
        "s34427.pcdn.co",
        "swmichigan.org",
        "www.berriencounty.org",
        "www.dnr.state.mi.us",
        "www.eatoncounty.org",
        "www.fs.usda.gov",
        "www.grandrapidsmi.gov",
        "www.gtrlc.org",
        "www.michigan.gov",
        "www.michiganwatertrails.org",
        "www.nilesmi.org",
        "www.fws.gov",
        "www.sjcity.com",
        "www.villageofberriensprings.com",
        "dnr.wisconsin.gov",
        "www.village.thiensville.wi.us",
        "www.villageofgraftonwi.gov",
        "www.auburnwa.gov",
        "www.cityofpuyallup.org",
        "www.puyallupwa.gov",
        "www.co.cowlitz.wa.us",
        "www.kentwa.gov",
        "www.mylongview.com",
        "www.mytpu.org",
        "wdfw.wa.gov",
        "www.oswegony.gov",
        "www.piercecountywa.gov",
        "ci.castle-rock.wa.us",
        "www.ci.castle-rock.wa.us",
        "www.toledowa.us",
        "www.kentcountymi.gov",
        "www.plainfieldmi.org",
        "cms7files1.revize.com",
        "myodfw.com",
        "www.oregon.gov",
        "www.douglascountyor.gov",
        "www.blm.gov",
      ].includes(new URL(spot.sourceUrl).hostname),
      `${spot.id} must use an approved government, land-manager, or regional public-access source`,
    );
    if (spot.latitude == null || spot.longitude == null) {
      continue;
    }
    const bounds = riverCoordinateBounds[riverId];
    assert(
      spot.latitude >= bounds.minLat && spot.latitude <= bounds.maxLat &&
        spot.longitude >= bounds.minLon && spot.longitude <= bounds.maxLon,
      `${spot.id} coordinate falls outside the audited ${riverId} corridor`,
    );
  }
}

const michiganSpotCounts = {
  pere_marquette: 16,
  betsie: 5,
  big_manistee: 9,
  muskegon: 14,
  st_joseph: 15,
  grand: 28,
  platte: 3,
  white: 10,
  bear_creek_manistee: 2,
  rogue_mi: 4,
} as const;
const allSpotIds = Object.values(RIVER_RUN_SPOT_FINDERS).flatMap((finder) =>
  finder.sections.flatMap((section) => section.spots.map((spot) => spot.id))
);
assert.equal(
  new Set(allSpotIds).size,
  allSpotIds.length,
  "Spot Finder IDs must remain globally unique",
);
assert.equal(
  allSpotIds.length,
  262,
  "The source-audited River Run inventory must contain 262 public access points",
);
for (const riverId of ["umpqua_mainstem", "north_umpqua"] as const) {
  const actualCount = RIVER_RUN_SPOT_FINDERS[riverId].sections.reduce(
    (total, section) => total + section.spots.length,
    0,
  );
  assert.equal(
    actualCount,
    17,
    `${riverId} must retain all 17 reconciled public fishing-access points`,
  );
}
for (const [riverId, expectedCount] of Object.entries(michiganSpotCounts)) {
  const actualCount = RIVER_RUN_SPOT_FINDERS[riverId].sections.reduce(
    (total, section) => total + section.spots.length,
    0,
  );
  assert.equal(
    actualCount,
    expectedCount,
    `${riverId} must retain its audited Michigan public-access inventory`,
  );
}
assert.equal(
  Object.values(michiganSpotCounts).reduce((total, count) => total + count, 0),
  106,
  "The audited Michigan River Run inventory must contain 106 access points",
);

for (const finder of Object.values(RIVER_RUN_SPOT_FINDERS)) {
  if (finder.riverRunAligned === false) continue;
  const document = ALL_CONFIGURATION_DOCUMENTS.find((candidate) =>
    candidate.river.riverId === finder.riverId
  );
  assert(
    document?.river.foundation,
    `${finder.riverId} needs a river foundation`,
  );
  const reachIds = new Set(
    document.river.foundation.reaches.map((reach) => reach.reachId),
  );
  const positions = finder.sections.map((section) => section.position);
  const positionOrder = positions.map((position) =>
    ["lower", "middle", "upper"].indexOf(position)
  );
  assert(
    positionOrder.every((order, index) =>
      order >= 0 && (index === 0 || order > positionOrder[index - 1])
    ),
    `${finder.riverId} must use a unique downstream-to-upstream subset of the canonical section structure`,
  );
  for (const section of finder.sections) {
    assert.equal(
      riverAccessSectionLabel(section.position),
      `${section.position[0].toUpperCase()}${
        section.position.slice(1)
      } Run Section`,
      `${finder.riverId}/${section.id} must derive its public section name from position`,
    );
    assert(
      section.rangeLabel.trim().length > 0,
      `${finder.riverId}/${section.id} needs concrete boundary context`,
    );
    assert(
      section.foundationReachIds.length > 0,
      `${finder.riverId}/${section.id} must reference canonical foundation geography`,
    );
    for (const reachId of section.foundationReachIds) {
      assert(
        reachIds.has(reachId),
        `${finder.riverId}/${section.id} references unknown reach ${reachId}`,
      );
    }
  }
}
for (const species of ["chinook_salmon", "coho_salmon"] as const) {
  assert.equal(
    riverRunSpotFinderForRiver("platte", species, "MI"),
    undefined,
    `Platte Spot Finder must remain hidden for ${species} until practical fishing access is audited inside its species corridor`,
  );
}
assert.deepEqual(
  riverRunSpotFinderForRiver("platte", "steelhead", "MI")?.sections.map((
    section,
  ) => section.id),
  ["platte_lower_access", "platte_weir_access"],
  "Platte Steelhead must expose the audited lower-corridor winter access",
);
assert.deepEqual(
  riverRunSpotFinderForRiver("grand", "chinook_salmon")?.sections.map((
    section,
  ) => section.id),
  ["grand_lower", "grand_middle"],
  "Grand Chinook must not receive access beyond its Webber Dam endpoint",
);
assert.deepEqual(
  riverRunSpotFinderForRiver("grand", "steelhead")?.sections.map((section) =>
    section.id
  ),
  ["grand_lower", "grand_middle", "grand_upper"],
  "Grand Steelhead may retain its accepted upper accessible corridor",
);
const grandChinookFinder = riverRunSpotFinderForRiver(
  "grand",
  "chinook_salmon",
);
assert(grandChinookFinder);
assert.equal(
  resolveRiverSpotFinderRecommendedSections(grandChinookFinder, {
    status: "active",
    foundationReachIds: [
      ...grandChinookFinder.sections.flatMap((section) =>
        section.foundationReachIds
      ),
      "grand_upper",
    ],
  }).recommendedSections.some((section) => section.id === "grand_upper"),
  false,
  "Grand Chinook must never recommend the species-ineligible above-Webber section",
);

for (const species of ["chinook_salmon", "coho_salmon", "steelhead"] as const) {
  const betsieFinder = riverRunSpotFinderForRiver("betsie", species, "MI");
  assert(betsieFinder);
  assert.deepEqual(
    betsieFinder.sections.map((section) => ({
      label: riverAccessSectionLabel(section.position),
      range: section.rangeLabel,
    })),
    [
      { label: "Lower Run Section", range: "Betsie Lake to US-31" },
      {
        label: "Upper Run Section",
        range: "US-31 to signed Homestead closure",
      },
    ],
    `Betsie ${species} must present two relative run sections ending at Homestead`,
  );
  assert.deepEqual(
    resolveRiverSpotFinderRecommendedSections(betsieFinder, {
      status: "active",
      foundationReachIds: betsieFinder.sections[1].foundationReachIds,
    })
      .recommendedSections.map((section) => section.id),
    ["betsie_us31_homestead"],
    `Betsie ${species} must map the terminal seasonal zone only to the supported reach below Homestead`,
  );
}

const pmFinder = riverRunSpotFinderForRiver(
  "pere_marquette",
  "chinook_salmon",
);
assert(pmFinder, "Pere Marquette Spot Finder must be available for Chinook");
const pmRecommendations = {
  beginning: ["pm_lower"],
  building: ["pm_lower", "pm_middle"],
  peak: ["pm_lower", "pm_middle", "pm_upper"],
  tapering: ["pm_middle", "pm_upper"],
  ending: ["pm_middle", "pm_upper"],
} as const;
for (const [stage, expectedSectionIds] of Object.entries(pmRecommendations)) {
  const seasonalZoneReachIds = pmFinder.sections
    .filter((section) => expectedSectionIds.some((id) => id === section.id))
    .flatMap((section) => section.foundationReachIds);
  const result = resolveRiverSpotFinderRecommendedSections(
    pmFinder,
    { status: "active", foundationReachIds: seasonalZoneReachIds },
  );
  assert.deepEqual(
    result.recommendedSections.map((section) => section.id),
    expectedSectionIds,
    `Pere Marquette ${stage} recommendations must follow the engine-owned seasonal zone`,
  );
  assert.equal(result.hasRecommendation, true);
  for (const section of result.recommendedSections) {
    assert.deepEqual(
      section.spots,
      pmFinder.sections.find((candidate) => candidate.id === section.id)?.spots,
      `${section.id} must retain every eligible public access without ranking`,
    );
  }
}
for (
  const [label, seasonalZone] of [
    ["missing", undefined],
    ["not started", { status: "not_started", foundationReachIds: [] }],
    ["complete", { status: "complete", foundationReachIds: [] }],
  ] as const
) {
  const result = resolveRiverSpotFinderRecommendedSections(
    pmFinder,
    seasonalZone,
  );
  assert.equal(
    result.hasRecommendation,
    false,
    `${label} seasonal zone must not imply a section recommendation`,
  );
  assert.deepEqual(result.otherSections, pmFinder.sections);
}
const oneSectionFinder = { sections: pmFinder.sections.slice(0, 1) };
const oneSection = resolveRiverSpotFinderRecommendedSections(
  oneSectionFinder,
  {
    status: "active",
    foundationReachIds: oneSectionFinder.sections[0].foundationReachIds,
  },
);
assert.deepEqual(
  oneSection.recommendedSections.map((section) => section.id),
  ["pm_lower"],
  "A one-section corridor must retain its only eligible section when its reach is active",
);

for (const species of ["chinook_salmon", "coho_salmon", "steelhead"] as const) {
  const finder = riverRunSpotFinderForRiver("st_joseph", species, "MI");
  assert(
    finder,
    `Michigan St. Joseph Spot Finder must be available for ${species}`,
  );
  assert.equal(
    finder.sections.reduce((total, section) => total + section.spots.length, 0),
    15,
    `Michigan St. Joseph Spot Finder must retain all 15 access points for ${species}`,
  );
  assert.equal(
    riverRunSpotFinderForRiver("st_joseph", species, "IN"),
    undefined,
    `Indiana St. Joseph Spot Finder must remain hidden until its access inventory is audited for ${species}`,
  );
}
const stJosephFinder = riverRunSpotFinderForRiver(
  "st_joseph",
  "steelhead",
  "MI",
);
assert(stJosephFinder);
const stJosephBuilding = resolveRiverSpotFinderRecommendedSections(
  stJosephFinder,
  {
    status: "active",
    foundationReachIds: stJosephFinder.sections.flatMap((section) =>
      section.foundationReachIds
    ),
  },
);
assert.deepEqual(
  stJosephBuilding.recommendedSections.map((section) => section.id),
  ["stjoe_lower", "stjoe_middle"],
  "A two-section corridor must recommend both supported sections while Building",
);
const stJosephEnding = resolveRiverSpotFinderRecommendedSections(
  stJosephFinder,
  {
    status: "active",
    foundationReachIds: stJosephFinder.sections.at(-1)!.foundationReachIds,
  },
);
assert.deepEqual(
  stJosephEnding.recommendedSections.map((section) => section.id),
  ["stjoe_middle"],
  "A two-section corridor must recommend only its upstream section while Ending",
);

for (const species of ["chinook_salmon", "coho_salmon"] as const) {
  const greenFinder = riverRunSpotFinderForRiver("green", species, "WA");
  assert(greenFinder, `Green Spot Finder must be available for ${species}`);
  assert.deepEqual(
    greenFinder.sections.map((section) => section.id),
    ["green_lower_audited", "green_middle_audited"],
    `Green ${species} must expose only the two audited sections below Highway 18`,
  );
  assert.doesNotMatch(
    JSON.stringify(greenFinder),
    /Flaming Geyser|Green River Natural Area|Duwamish Gardens/,
    `Green ${species} must withhold access with a seasonal or fishing-source mismatch`,
  );

  const puyallupFinder = riverRunSpotFinderForRiver(
    "puyallup",
    species,
    "WA",
  );
  assert(
    puyallupFinder,
    `Puyallup Spot Finder must be available for ${species}`,
  );
  assert.deepEqual(
    puyallupFinder.sections.map((section) => section.position),
    ["middle", "upper"],
    `Puyallup ${species} must preserve the missing lower-access section instead of relabeling`,
  );
  assert.match(
    puyallupFinder.orientationNote,
    /No lower-river public sport-fishing access/i,
  );

  const cowlitzFinder = riverRunSpotFinderForRiver("cowlitz", species, "WA");
  assert(cowlitzFinder, `Cowlitz Spot Finder must be available for ${species}`);
  assert.deepEqual(
    cowlitzFinder.sections.map((section) => section.position),
    ["lower", "middle", "upper"],
  );
  assert.deepEqual(
    cowlitzFinder.sections.at(-1)?.spots.map((spot) => spot.name),
    ["Wallace Bar", "Toledo Boat Launch", "Blue Creek", "Barrier Dam"],
    "Cowlitz terminal access must retain the source-audited sites and stop at the Barrier deadline",
  );
}
for (const riverId of ["green", "puyallup", "cowlitz"]) {
  assert.equal(
    RIVER_RUN_SPOT_FINDERS[riverId].safetyLink?.url,
    "https://wdfw.wa.gov/fishing/regulations/emergency-rules",
    `${riverId} must open current WDFW emergency rules`,
  );
  assert.equal(
    riverRunSpotFinderForRiver(riverId, "steelhead", "WA"),
    undefined,
    `${riverId} Spot Finder must remain unavailable for deferred Steelhead`,
  );
}

for (const [id, count] of [
  ["cowlitz", 8], ["clackamas", 7], ["umpqua_mainstem", 17], ["north_umpqua", 7],
] as const) {
  const finder = riverRunSpotFinderForRiver(id, "steelhead", id === "cowlitz" ? "WA" : "OR", "winter");
  assert(finder);
  assert.equal(finder.sections.flatMap((s) => s.spots).length, count);
  assert(!finder.sections.some((s) =>
    ["north_umpqua_upper_wsr_access", "clackamas_coho_corridor"].includes(s.id)
  ));
}
let recommendationMatrixCases = 0;
let earlyBuildingDescriptionCases = 0;
for (const document of ALL_CONFIGURATION_DOCUMENTS) {
  const presentations = document.river.presentationContexts ?? [{
    state: document.river.state,
    foundationReachIds: undefined,
  }];
  for (const run of document.runs) {
    assert(
      run.seasonalZonePlan,
      `${run.runId} needs an audited Seasonal Zone plan`,
    );
    if (run.runType === "holding") {
      assert.equal(
        run.seasonalZonePlan.earlyApproach,
        undefined,
        `${run.runId} must not imply a new lake-to-river approach`,
      );
      assert(
        run.seasonalZonePlan.winterHoldingGuidance
          ?.preferredStartReachIds.length,
        `${run.runId} needs at least one audited preferred winter starting reach`,
      );
    } else {
      assert(
        run.seasonalZonePlan.earlyApproach?.label,
        `${run.runId} needs river-specific early approach context`,
      );
    }
    for (
      const [phase, reachIds] of Object.entries(run.seasonalZonePlan.phases)
    ) {
      assert(
        reachIds.length > 0,
        `${run.runId}/${phase} needs at least one audited phase reach`,
      );
    }
    for (const presentation of presentations) {
      const finder = riverRunSpotFinderForRiver(
        document.river.riverId,
        run.species,
        presentation.state,
      );
      if (!finder) continue;
      for (const localDate of FULL_YEAR_REPLAY_DATES) {
        const stage = resolveRunStage(run, localDate);
        const fishInRiver = scoreFishInRiver(run, localDate);
        const originalStageLabel = stage.label;
        const originalPresenceScore = fishInRiver.score;
        const stageDescription = migrationStageDescription(
          stage,
          fishInRiver,
          run.runType === "holding",
        );
        assert.equal(
          stage.label,
          originalStageLabel,
          `${run.runId}/${localDate} description selection must not change the Migration Stage title`,
        );
        assert.equal(
          fishInRiver.score,
          originalPresenceScore,
          `${run.runId}/${localDate} description selection must not change Fish In River`,
        );
        if (
          stage.stage === "building" && run.runType !== "holding" &&
          fishInRiver.curveFraction <= 0.3
        ) {
          earlyBuildingDescriptionCases += 1;
          assert.equal(
            stage.label,
            "Building",
            `${run.runId}/${localDate} must keep Building as the canonical title`,
          );
          assert.match(
            stageDescription,
            /early part of its Building stage[\s\S]*seasonal presence is still low/i,
            `${run.runId}/${localDate} must explain low presence in the Building description`,
          );
        } else {
          assert.doesNotMatch(
            stageDescription,
            /early part of its Building stage/i,
            `${run.runId}/${localDate} must not receive early-Building copy outside low-presence Building`,
          );
        }
        const seasonalZone = resolveSeasonalZone({
          river: document.river,
          run,
          stage,
          localDate,
          presentationReachIds: presentation.foundationReachIds,
        });
        const result = resolveRiverSpotFinderRecommendedSections(
          finder,
          seasonalZone,
        );
        recommendationMatrixCases += 1;
        if (stage.stage === "pre_run" && run.runType !== "holding") {
          assert.equal(
            seasonalZone.earlyApproach?.phase,
            "before_migration",
            `${run.runId}/${presentation.state}/${localDate} must show early direction throughout Before Migration`,
          );
        }
        if (stage.stage === "beginning" && run.runType !== "holding") {
          assert.equal(
            seasonalZone.earlyApproach?.phase,
            "beginning",
            `${run.runId}/${presentation.state}/${localDate} must retain early direction during Beginning`,
          );
        }
        if (stage.stage === "building") {
          assert.equal(
            seasonalZone.earlyApproach,
            undefined,
            `${run.runId}/${presentation.state}/${localDate} must remove lake/harbor/mouth direction during Building`,
          );
          if (run.runType === "holding") {
            assert.deepEqual(
              seasonalZone.foundationReachIds,
              run.seasonalZonePlan.phases.beginning.filter((reachId) =>
                !presentation.foundationReachIds ||
                presentation.foundationReachIds.includes(reachId)
              ),
              `${run.runId}/${presentation.state}/${localDate} must retain its complete presentation-specific holding corridor`,
            );
          } else {
            assert.equal(
              seasonalZone.foundationReachIds.some((reachId) =>
                run.seasonalZonePlan!.phases.beginning.includes(reachId)
              ),
              false,
              `${run.runId}/${presentation.state}/${localDate} must shift away from its Beginning approach reach during Building`,
            );
          }
        }
        const expected: RiverAccessSection[] = finder.sections.filter((
          section,
        ) =>
          section.foundationReachIds.some((reachId) =>
            seasonalZone.foundationReachIds.includes(reachId)
          )
        );
        if (seasonalZone.status !== "active" || expected.length === 0) {
          assert.equal(
            result.hasRecommendation,
            false,
            `${run.runId}/${presentation.state}/${localDate} must fail closed without an active seasonal-zone overlap`,
          );
          assert.deepEqual(result.otherSections, finder.sections);
          continue;
        }
        assert.deepEqual(
          result.recommendedSections.map((section) => section.id),
          expected.map((section) => section.id),
          `${run.runId}/${presentation.state}/${localDate} must map the engine's seasonal-zone reaches exactly`,
        );
        if (run.runType === "holding") {
          assert.deepEqual(
            result.recommendedSections.map((section) => section.id),
            expected.map((section) => section.id),
            `${run.runId}/${presentation.state}/${localDate} must recommend every species-specific audited holding-corridor section`,
          );
          assert.deepEqual(
            result.otherSections.map((section) => section.id),
            finder.sections.filter((section) =>
              !expected.some((candidate) => candidate.id === section.id)
            ).map((section) => section.id),
          );
          const expectedPreferredSections = expected.filter((section) =>
            section.foundationReachIds.some((reachId) =>
              seasonalZone.winterHoldingGuidance?.preferredStartReachIds
                .includes(reachId)
            )
          );
          assert.deepEqual(
            result.preferredStartSections.map((section) => section.id),
            expectedPreferredSections.map((section) => section.id),
            `${run.runId}/${presentation.state}/${localDate} must expose its evidence-ranked winter starting water`,
          );
          assert.deepEqual(
            result.viableWinterSections.map((section) => section.id),
            expected
              .filter((section) =>
                !expectedPreferredSections.some((preferred) =>
                  preferred.id === section.id
                )
              )
              .map((section) => section.id),
            `${run.runId}/${presentation.state}/${localDate} must retain every non-primary holding section as viable winter water`,
          );
          assert.equal(
            seasonalZone.winterHoldingGuidance?.activityScopeCopy,
            run.activity?.scopeCopy,
            `${run.runId}/${presentation.state}/${localDate} must carry the measured-reach Activity limitation into Spot Finder`,
          );
        }
        assert.equal(result.hasRecommendation, true);
        for (const section of result.recommendedSections) {
          assert.equal(
            result.otherSections.some((candidate) =>
              candidate.id === section.id
            ),
            false,
            `${section.id} must not be duplicated across recommended and other access`,
          );
        }
      }
    }
  }
}
assert(
  recommendationMatrixCases > 20_000,
  "Spot Finder recommendation QA must exercise the full river/species/state/daily matrix",
);

assert.doesNotMatch(
  riverRunScreen,
  /sourceLocationHint|spot\.latitude|spot\.longitude/,
  "The UI must not turn internal location hints or coordinates into customer navigation",
);

const retiredSpotFinderSources =
  /stelprdb5180864|stelprd3807298|sjcity\.com\/parksrec\/page\/riverview-park|SR24-St-Joesph-River-Assessment/;
assert.doesNotMatch(
  JSON.stringify(RIVER_RUN_SPOT_FINDERS),
  retiredSpotFinderSources,
  "Known retired Spot Finder source URLs must not return",
);
const seventySecondStreet = RIVER_RUN_SPOT_FINDERS.pere_marquette.sections
  .flatMap((section) => section.spots)
  .find((spot) => spot.id === "pm_72nd_angler");
assert.equal(
  seventySecondStreet?.sourceUrl,
  "https://www.fs.usda.gov/r09/huron-manistee/recreation/72nd-st-angler-access",
  "72nd Street must use its live individual Forest Service access page",
);

assert.deepEqual(
  RIVER_RUN_SPOT_FINDERS.platte.sections.flatMap((section) =>
    section.eligibleSpecies ?? []
  ),
  ["steelhead", "steelhead"],
  "Platte access must remain limited to its explicitly audited Steelhead corridor",
);
const sectionSpotNames = (riverId: string, sectionId: string) =>
  RIVER_RUN_SPOT_FINDERS[riverId].sections.find((section) =>
    section.id === sectionId
  )?.spots.map((spot) => spot.name);
assert.deepEqual(
  sectionSpotNames("pere_marquette", "pm_middle"),
  [
    "Custer Weir & Boat Launch",
    "Indian Bridge River Access",
    "Walhalla Road Bridge",
    "Maple Leaf Angler Access",
  ],
  "Pere Marquette middle access must follow the audited downstream-to-upstream order",
);
assert.deepEqual(
  sectionSpotNames("pere_marquette", "pm_upper"),
  [
    "Upper Branch Bridge Landing",
    "Sulak River Access",
    "Rainbow Rapids Access",
    "Bowman Bridge River Access",
    "Rosebush Bend Angler Access",
    "Gleason's Landing",
    "Claybanks River Access",
    "Green Cottage Access",
    "72nd Street Angler Trail",
    "M-37 Bridge Access",
  ],
  "Pere Marquette upper access must follow the audited downstream-to-upstream order",
);
assert.deepEqual(
  sectionSpotNames("grand", "grand_lower")?.slice(0, 4),
  [
    "Grand Haven State Park Pier & Boardwalk",
    "Ottawa Sands — Sag Kayak Launch",
    "Connor Bayou",
    "Riverside Park Boat Launch",
  ],
  "Grand lower access must begin at the public mouth and lower-corridor sites",
);
assert.deepEqual(
  sectionSpotNames("clackamas", "clackamas_lower_river"),
  ["Clackamette Park", "Cross Memorial Park", "Riverside Park", "Carver Park"],
  "Clackamas lower access must retain Riverside Park in downstream-to-upstream order",
);
const henrySchuette = RIVER_RUN_SPOT_FINDERS.manitowoc.sections
  .flatMap((section) => section.spots)
  .find((spot) => spot.id === "manitowoc_schuette");
assert(henrySchuette?.accessKinds.includes("carry_in"));
assert(!henrySchuette?.accessKinds.includes("boat_ramp"));
assert.deepEqual(
  sectionSpotNames("oswego", "oswego_terminal_tailwater"),
  [
    "Linear Park",
    "Oswego River Walk East",
    "Oswego River Municipal Launch near Lock O8",
  ],
  "Oswego terminal access must distinguish the public east-bank river walk",
);
assert.deepEqual(
  sectionSpotNames("green", "green_middle_audited"),
  ["Van Doren's Landing", "Fenster Nature Park"],
  "Green middle access must retain the reopened hand-carry launch",
);
assert.deepEqual(
  sectionSpotNames("puyallup", "puyallup_upper_audited"),
  ["Riverside Park Boat Slide", "Weiss"],
  "Puyallup upper access must retain the permit-controlled Riverside boat slide",
);
assert.deepEqual(
  sectionSpotNames("cowlitz", "cowlitz_middle_audited"),
  [
    "Cook Ferry Trail System",
    "Al Helenberg Memorial Boat Launch",
    "Hog Island Access",
  ],
  "Cowlitz middle access must retain the audited Castle Rock and Hog Island sequence",
);
assert.deepEqual(
  sectionSpotNames("st_joseph", "stjoe_lower")?.slice(0, 4),
  [
    "Silver Beach South Pier Access",
    "Tiscornia North Pier Access",
    "Marina Island City Boat Launch",
    "Paddler Park at East Basin",
  ],
  "St. Joseph lower access must distinguish both piers and the municipal launch",
);
assert.deepEqual(
  sectionSpotNames("big_manistee", "manistee_middle"),
  ["Bear Creek Access", "Blacksmith Bayou", "High Bridge Access"],
  "Big Manistee middle access must stop at High Bridge",
);
assert.deepEqual(
  sectionSpotNames("big_manistee", "manistee_upper")?.slice(0, 3),
  [
    "Sawdust Hole River Access",
    "Suicide Bend River Access",
    "Tunk Hole River Access",
  ],
  "Big Manistee accesses above High Bridge must remain in the Tippy Dam reach",
);
assert.deepEqual(
  sectionSpotNames("grand", "grand_lower")?.slice(-2),
  ["Grandville Access", "Johnson Park"],
  "Grand lower access must stop below Sixth Street Dam",
);
assert.deepEqual(
  sectionSpotNames("grand", "grand_middle")?.slice(0, 4),
  [
    "Riverside Park River Access",
    "Rogue River Mouth",
    "Knapp Street Bridge",
    "Ada Access",
  ],
  "Grand access above Sixth Street must remain in the middle passage corridor",
);
assert.match(
  RIVER_RUN_SPOT_FINDERS.grand.orientationNote,
  /Coho and Steelhead only; Chinook River Run guidance stops at Webber Dam/,
  "Grand Spot Finder must disclose the species-specific Webber endpoint",
);
assert.doesNotMatch(
  JSON.stringify(RIVER_RUN_SPOT_FINDERS.white),
  /Island Landing/,
  "White Spot Finder must stop below impassable Hesperia Dam",
);
for (const riverId of ["milwaukee", "sheboygan", "root", "bois_brule"]) {
  assert.equal(
    RIVER_RUN_SPOT_FINDERS[riverId].safetyLink?.url,
    "https://dnr.wisconsin.gov/topic/Fishing/seasons",
    `${riverId} must open current Wisconsin rules instead of Michigan closures`,
  );
}
assert.doesNotMatch(
  JSON.stringify(
    RIVER_RUN_SPOT_FINDERS.milwaukee.sections.flatMap((section) =>
      section.spots.map((spot) => spot.name)
    ),
  ),
  /Veterans Memorial Park/,
  "Milwaukee Spot Finder must stop below Bridge Street Dam",
);
const bruleLowerSection = RIVER_RUN_SPOT_FINDERS.bois_brule.sections.find(
  (section) => section.id === "bois_brule_mouth_lower",
);
assert.deepEqual(
  bruleLowerSection?.spots.slice(-2).map((spot) => spot.name),
  ["Cloverland Park", "Highway 13 Landing"],
  "Cloverland Park and Highway 13 Landing must remain below the Brule fishway",
);
assert.doesNotMatch(
  JSON.stringify(
    RIVER_RUN_SPOT_FINDERS.root.sections.flatMap((section) =>
      section.spots.map((spot) => spot.name)
    ),
  ),
  /Colonial Park|Quarry Lake Park|Horlick Dam/,
  "Root Spot Finder must stop at the Steelhead Facility product endpoint",
);
assert.doesNotMatch(
  JSON.stringify(
    RIVER_RUN_SPOT_FINDERS.bois_brule.sections.flatMap((section) =>
      section.spots.map((spot) => spot.name)
    ),
  ),
  /Culhane Road|Mays Ledges|Red Gate|CTH FF Roadside/,
  "Bois Brule Spot Finder must exclude private-roadside and closed-refuge locations",
);
assert.match(
  riverRunScreen,
  /if \(!canAttemptReport\)[\s\S]*?setShowSubscribePrompt\(true\)/,
  "Public River Migration reports must retain entitlement enforcement",
);
assert.match(
  riverRunScreen,
  /Real provider readings · observation age shown\./,
  "Gauge Read must retain customer-facing live-provider provenance",
);
assert.match(
  riverRunScreen,
  /OPTICAL SENSOR · RAW FNU[\s\S]*?RAW SENSOR READING/,
  "Turbidity tiles must identify FNU as a raw optical sensor reading",
);
assert.match(
  riverRunScreen,
  /does not affect River Run scores/,
  "Gauge Read must keep turbidity explicitly outside every scored primitive",
);
assert.match(
  riverRunScreen,
  /orderedMetrics\.length === 4 \? 2 : 3/,
  "Gauge Read must use a balanced two-by-two grid for four metrics and three columns for five or six",
);
assert.doesNotMatch(
  riverRunScreen,
  /style=\{styles\.liveMetricFreshness\}/,
  "Gauge Read tiles must leave update details to Sources & Data Age",
);
assert.match(
  riverRunScreen,
  /SOURCES & DATA AGE[\s\S]*?liveMetricFreshnessCopy\(metric\)/,
  "Sources & Data Age must retain per-metric update details",
);
assert.match(
  riverRunScreen,
  /`Typical · \$\{typicalRange \?\? "Unavailable"\}`/,
  "Live Gauge Read tiles must present the percentile range used by their status badge",
);
assert.match(
  riverRunScreen,
  /typical range · median \$\{median\}/,
  "Gauge Read details must identify recent-era ranges and their median",
);
assert.match(
  riverRunScreen,
  /historicalAverage \?\? "—"[\s\S]*?HISTORICAL DATE AVG/,
  "Historical-only temperature must present its archival value as an explicitly labeled date average",
);
assert.match(
  riverRunScreen,
  /NO LIVE SENSOR[\s\S]*?historicalOnly \? "ARCHIVE" : "24H"[\s\S]*?historicalOnly \? "No 24H trend" : trend/,
  "Historical-only temperature must use compact sensor and trend status labels",
);
assert.match(
  riverRunScreen,
  /metric\.metric === "water_temp_f"[\s\S]*?metric\.value == null[\s\S]*?seasonalContext\?\.source\.endsWith\("_archive"\) === true/,
  "Historical-only temperature must recognize archive context from every approved provider",
);
assert.doesNotMatch(
  riverRunScreen,
  /seasonalContext\?\.source\.startsWith\("usgs_approved_"\)/,
  "Historical-only temperature display must not be limited to USGS archive sources",
);

assert.equal(
  packageJson.scripts?.["dev:river-run"],
  undefined,
  "The obsolete fixture-mode development command must be removed",
);
assert.equal(
  packageJson.scripts?.["dev:river-run:clear"],
  undefined,
  "The obsolete fixture-mode clear command must be removed",
);

console.log(
  `River Run UI QA passed: ${recommendationMatrixCases} daily river/species/state Spot Finder cases, ${earlyBuildingDescriptionCases} global low-presence Building descriptions, capability-gated positive-only Push Watch, protected admin review, entitlement checks intact, and no internal fixture controls/copy.`,
);
