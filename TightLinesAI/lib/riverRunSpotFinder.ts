export type RiverAccessKind =
  | "shore_fishing"
  | "wade_access"
  | "fishing_platform"
  | "boat_ramp"
  | "carry_in"
  | "walk_in";

export type RiverAccessSpecies =
  | "chinook_salmon"
  | "coho_salmon"
  | "steelhead"
  | "lake_run_brown_trout";

export type RiverAccessSectionPosition = "lower" | "middle" | "upper";

export type RiverAccessSeasonalZone = {
  status: "not_started" | "active" | "complete";
  foundationReachIds: readonly string[];
  winterHoldingGuidance?: {
    preferredStartReachIds: readonly string[];
    activityScopeCopy: string;
    allCorridorSectionsViable: true;
  };
};

export type RiverAccessSpot = {
  id: string;
  name: string;
  latitude?: number;
  longitude?: number;
  sourceLocationHint?: string;
  accessKinds: RiverAccessKind[];
  detail: string;
  caution?: string;
  sourceLabel: string;
  sourceUrl: string;
  sourceLocator: string;
  verifiedOn: string;
};

export type RiverAccessSection = {
  id: string;
  /** IDs from the river foundation; access geography must not fork from it. */
  foundationReachIds: string[];
  /** Relative position inside the supported River Run corridor. */
  position: RiverAccessSectionPosition;
  /** Concrete downstream-to-upstream boundaries shown below the position. */
  rangeLabel: string;
  /** Omit when the section applies to every supported run on the river. */
  eligibleSpecies?: RiverAccessSpecies[];
  spots: RiverAccessSpot[];
};

export type RiverSpotFinder = {
  riverId: string;
  riverName: string;
  supportedStates?: string[];
  orientationNote: string;
  /** False when the inventory does not describe the selected migration corridor. */
  riverRunAligned?: boolean;
  safetyLink?: {
    label: string;
    url: string;
  };
  sections: RiverAccessSection[];
};

export type RiverSpotFinderRecommendedSections = {
  /** Audited sections overlapping the engine-owned seasonal zone. */
  recommendedSections: RiverAccessSection[];
  /** Winter sections with the strongest accepted measured-condition coverage. */
  preferredStartSections: RiverAccessSection[];
  /** Other audited sections that remain viable throughout the winter corridor. */
  viableWinterSections: RiverAccessSection[];
  /** Audited access sections outside the active seasonal zone. */
  otherSections: RiverAccessSection[];
  /** False outside an active run or when no audited section overlaps. */
  hasRecommendation: boolean;
};

/** Maps the engine's single seasonal-zone result onto audited access sections. */
export function resolveRiverSpotFinderRecommendedSections(
  finder: Pick<RiverSpotFinder, "sections">,
  seasonalZone?: RiverAccessSeasonalZone,
): RiverSpotFinderRecommendedSections {
  if (
    seasonalZone?.status !== "active" ||
    seasonalZone.foundationReachIds.length === 0
  ) {
    return {
      recommendedSections: [],
      preferredStartSections: [],
      viableWinterSections: [],
      otherSections: finder.sections,
      hasRecommendation: false,
    };
  }
  const activeReachIds = new Set(seasonalZone.foundationReachIds);
  const recommendedSections = finder.sections.filter((section) =>
    section.foundationReachIds.some((reachId) => activeReachIds.has(reachId))
  );
  if (recommendedSections.length === 0) {
    return {
      recommendedSections: [],
      preferredStartSections: [],
      viableWinterSections: [],
      otherSections: finder.sections,
      hasRecommendation: false,
    };
  }
  const recommendedSectionIds = new Set(
    recommendedSections.map((section) => section.id),
  );
  const preferredStartReachIds = new Set(
    seasonalZone.winterHoldingGuidance?.preferredStartReachIds ?? [],
  );
  const preferredStartSections = recommendedSections.filter((section) =>
    section.foundationReachIds.some((reachId) =>
      preferredStartReachIds.has(reachId)
    )
  );
  const preferredStartSectionIds = new Set(
    preferredStartSections.map((section) => section.id),
  );
  const viableWinterSections = seasonalZone.winterHoldingGuidance
    ? recommendedSections.filter((section) =>
      !preferredStartSectionIds.has(section.id)
    )
    : [];
  return {
    recommendedSections,
    preferredStartSections,
    viableWinterSections,
    otherSections: finder.sections.filter(
      (section) => !recommendedSectionIds.has(section.id),
    ),
    hasRecommendation: true,
  };
}

export function riverAccessSectionLabel(
  position: RiverAccessSectionPosition,
): string {
  return `${position[0].toUpperCase()}${position.slice(1)} Run Section`;
}

const DNR_BOATING_SOURCE =
  "https://experience.arcgis.com/experience/cc091ec1b6a24d7a98010f8de57fd189/page/Explore";
const DNR_CENTRAL_FISHERIES_SOURCE =
  "https://www.michigan.gov/dnr/managing-resources/fisheries/units/c-michigan";
const DNR_CLOSURES = "https://www.michigan.gov/dnr/about/newsroom/closures";
const NPS_PLATTE_ACCESS =
  "https://www.nps.gov/places/000/platte-river-point-water-access.htm";
const NPS_SLEEPING_BEAR_COMPENDIUM =
  "https://www.nps.gov/slbe/learn/management/superintendent-compendium.htm";
const DNR_ROGUE_RIVER_PLAN =
  "https://www.michigan.gov/dnr/-/media/Project/Websites/dnr/Documents/Fisheries/NaturalRivers/Rogue_River_Plan.pdf?rev=6a9bfe649fa541dda8675bc3cef972ec";
const PM_DNR_MAP =
  "https://www.michigan.gov/dnr/-/media/Project/Websites/dnr/Documents/PublicLands/LandUse/PereMarquette_WandSCorr_BAS.pdf?hash=ABAC24175FEE11C3485EE721B453B6D5&rev=d2b6e8bef18642bab650618c7a6c4471";
const PM_FOREST_SERVICE_PLAN =
  "https://www.fws.gov/rivers/sites/rivers/files/documents/plans/pere-marquette-plan.pdf";
const NILES_RECREATION_PLAN =
  "https://www.nilesmi.org/document_center/department/DPW/City%20of%20Niles%2021-26%20PR%20Plan%20Final.pdf";
const WHITE_RIVER_MAP =
  "https://s34427.pcdn.co/wp-content/uploads/2021/09/NCTC_White-River_Map_11x17_8-20-21_web.pdf";
const WI_MILWAUKEE_ACCESS_MAP =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_MilwaukeeRiverAccess.pdf";
const WI_SHEBOYGAN_ACCESS_MAP =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_SheboyganRiverAccess.pdf";
const WI_ROOT_ACCESS_MAP =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_RootRiverAccess.pdf";
const WI_KEWAUNEE_ACCESS_MAP =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_KewauneeRiverAccess.pdf";
const OR_CLACKAMAS_ACCESS =
  "https://myodfw.com/sites/default/files/2026-04/50_in_60_flyer.pdf";
const WI_MANITOWOC_ACCESS_MAP =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_ManitowocBranchAccess.pdf";
const MANITOWOC_CITY_PARKS = "https://www.manitowoc.org/Facilities";
const MANITOWOC_COUNTY_ACCESS =
  "https://manitowoccountywi.gov/departments/parks/lake-access/manitowoc-river-access/";
const MANITOWOC_LOWER_CATO =
  "https://manitowoccountywi.gov/departments/parks/county-parks/lower-cato-falls/";
const NY_OSWEGO_RIVER = "https://dec.ny.gov/places/oswego-river";
const NY_OSWEGO_LAUNCHES =
  "https://dec.ny.gov/things-to-do/boating/launch-sites/oswego-county";
const KEWAUNEE_CITY_MARINA = "https://cityofkewauneewi.gov/departments/marina/";
const KEWAUNEE_CITY_RECREATION_PLAN =
  "https://cityofkewauneewi.gov/wp-content/uploads/2025/08/2025.08.11-City-Council-Agenda-Packet-1.pdf";
const KEWAUNEE_BRUEMMER_TRAIL =
  "https://www.visitkewauneecounty.com/explore/parks-and-trails/bruemmer-park-trail/";
const IN_TRAIL_CREEK_ACCESS =
  "https://www.in.gov/dnr/fish-and-wildlife/fishing/lake-michigan-fishing/";
const WI_FALL_FISHING_GUIDE =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LM_closetohome_letter.pdf";
const WI_BRULE_ACCESS_REPORT =
  "https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/LS_LowerBoisBruleRiverCreelSurvey2018.pdf";
const WI_BRULE_PADDLING =
  "https://dnr.wisconsin.gov/topic/StateForests/bruleriver/recreation/paddle";
const WI_FISHING_RULES = "https://dnr.wisconsin.gov/topic/Fishing/seasons";
const WA_EMERGENCY_RULES =
  "https://wdfw.wa.gov/fishing/regulations/emergency-rules";
const ODFW_ROSEBURG_FISHING_ACCESS =
  "https://myodfw.com/articles/50-places-go-fishing-within-60-minutes-roseburg";
const OREGON_MARINE_ACCESS_REPORT =
  "https://www.oregon.gov/osmb/boater-info/Pages/Opportunities-and-Access.aspx";
const DOUGLAS_PARK_NEWS = "https://www.douglascountyor.gov/828/News-Updates";

const DNR_FACILITY_SEARCH_NAMES: Record<string, string> = {
  betsie_river_road: "River Road",
  betsie_grace_road: "Grace Road",
  betsie_us31: "US 31",
  betsie_homestead: "Homestead Dam",
  grand_ada: "Ada",
  grand_grandriverpark: "Georgetown",
  grand_grandville: "Grandville",
  grand_indian: "Indian Channel",
  grand_ionia: "Ionia Fairground",
  grand_jaycee: "Jaycees Park",
  grand_johnson: "Johnson Park",
  grand_knapp: "Knapp Street Bridge",
  grand_lyons: "Lyons",
  grand_moores: "Moores Park",
  grand_riverside: "Riverside Drive",
  grand_robinson: "Robinson",
  grand_rogue: "Rogue River Mouth",
  grand_saranac: "Saranac",
  grand_towner: "Towner Road",
  grand_webber: "Webber Impoundment",
  manistee_tippy_lower: "Tippy Dam",
  stjoe_benton: "Benton Harbor",
  stjoe_buchanan: "Buchanan",
  stjoe_jasper: "Jasper Dairy Road",
  stjoe_riverview: "Riverview Park",
};

const SOURCE_LOCATOR_OVERRIDES: Record<string, string> = {
  muskegon_bridgeton:
    "On the linked DNR page, find “Warner Road (Bridgeton Township) boat access”.",
  muskegon_anderson:
    "On the linked DNR page, find “Felch Street (Anderson Flats) DNR boat access”.",
  muskegon_72nd:
    "On the linked DNR page, find “DNR 72nd Street shore fishing access”.",
};

const directSourceLocator = (name: string) =>
  `The linked source names “${name}” and describes its public access.`;

const namedSourceLocator = (name: string) =>
  `Use the linked site or facility details to confirm “${name}” and the stated public access.`;

const dnrSpot = (
  id: string,
  name: string,
  latitude: number,
  longitude: number,
  accessKinds: RiverAccessKind[],
  detail: string,
  caution?: string,
  sourceUrl = DNR_BOATING_SOURCE,
): RiverAccessSpot => ({
  id,
  name,
  latitude,
  longitude,
  accessKinds,
  detail,
  caution,
  sourceLabel: "Michigan DNR public access inventory",
  sourceUrl,
  sourceLocator: SOURCE_LOCATOR_OVERRIDES[id] ??
    (sourceUrl === DNR_BOATING_SOURCE
      ? `In the official facility finder, search “${
        DNR_FACILITY_SEARCH_NAMES[id] ?? name
      }”.`
      : directSourceLocator(name)),
  verifiedOn: "2026-08-30",
});

const namedSpot = (
  id: string,
  name: string,
  sourceLocationHint: string,
  accessKinds: RiverAccessKind[],
  detail: string,
  sourceLabel: string,
  sourceUrl: string,
  caution?: string,
  verifiedOn = "2026-08-30",
  sourceLocator = namedSourceLocator(name),
): RiverAccessSpot => ({
  id,
  name,
  sourceLocationHint,
  accessKinds,
  detail,
  caution,
  sourceLabel,
  sourceUrl,
  sourceLocator,
  verifiedOn,
});

const sourcedCoordinateSpot = (
  id: string,
  name: string,
  latitude: number,
  longitude: number,
  accessKinds: RiverAccessKind[],
  detail: string,
  sourceLabel: string,
  sourceUrl: string,
  caution?: string,
  verifiedOn = "2026-08-30",
): RiverAccessSpot => ({
  id,
  name,
  latitude,
  longitude,
  accessKinds,
  detail,
  caution,
  sourceLabel,
  sourceUrl,
  sourceLocator: directSourceLocator(name),
  verifiedOn,
});

const sourceMappedSpot = (
  id: string,
  name: string,
  accessKinds: RiverAccessKind[],
  detail: string,
  sourceLabel: string,
  sourceUrl: string,
  sourceLocator: string,
  caution?: string,
  verifiedOn = "2026-08-30",
): RiverAccessSpot => ({
  id,
  name,
  accessKinds,
  detail,
  caution,
  sourceLabel,
  sourceUrl,
  sourceLocator,
  verifiedOn,
});

const odfwRoseburgSpot = (
  id: string,
  name: string,
  sourceLocationHint: string,
  accessKinds: RiverAccessKind[],
  detail: string,
  caution?: string,
): RiverAccessSpot =>
  namedSpot(
    id,
    name,
    sourceLocationHint,
    accessKinds,
    detail,
    "Oregon Department of Fish and Wildlife — 50 places to fish near Roseburg",
    ODFW_ROSEBURG_FISHING_ACCESS,
    caution,
    "2026-10-01",
    `On the linked ODFW list, find “${name}” for its fishing-access description and directions.`,
  );

const nySalmonAccess = (
  id: string,
  name: string,
  location: string,
  accessKinds: RiverAccessKind[],
  detail: string,
  caution?: string,
): RiverAccessSpot => ({
  id,
  name,
  sourceLocationHint: `${name}, ${location}, Salmon River, New York`,
  accessKinds,
  detail,
  caution,
  sourceLabel: "New York State Department of Environmental Conservation",
  sourceUrl: "https://dec.ny.gov/places/salmon-river",
  sourceLocator: `Open Access and find “${name} — ${location}.”`,
  verifiedOn: "2026-08-31",
});

export const RIVER_RUN_SPOT_FINDERS: Record<string, RiverSpotFinder> = {
  betsie: {
    riverId: "betsie",
    riverName: "Betsie River",
    orientationNote:
      "The sections match the River Run corridor and end at the signed Homestead closure.",
    sections: [
      {
        id: "betsie_lake_us31",
        foundationReachIds: ["betsie_lake_to_us31"],
        position: "lower",
        rangeLabel: "Betsie Lake to US-31",
        spots: [
          dnrSpot(
            "betsie_lower_river",
            "Lower River Road",
            44.61893848,
            -86.16838592,
            ["boat_ramp"],
            "Gravel launch sharing parking with the Betsie Valley Trail; Recreation Passport required.",
            undefined,
            "https://www.michigan.gov/recsearch/trails/betsie-valley-trail",
          ),
          dnrSpot(
            "betsie_river_road",
            "River Road",
            44.61739186,
            -86.12253557,
            ["carry_in"],
            "Timber-step carry-down with a separate gravel small-craft access; Recreation Passport required.",
          ),
          dnrSpot(
            "betsie_grace_road",
            "Grace Road",
            44.60566474,
            -86.11287435,
            ["carry_in", "fishing_platform"],
            "Gravel carry-down with timber steps. The riverside pier can be unusable at low water.",
          ),
          dnrSpot(
            "betsie_us31",
            "US-31 Access",
            44.60039044,
            -86.09680169,
            ["walk_in"],
            "Gravel public access with parking; Recreation Passport and posted hours apply.",
          ),
        ],
      },
      {
        id: "betsie_us31_homestead",
        foundationReachIds: ["betsie_us31_to_homestead"],
        position: "upper",
        rangeLabel: "US-31 to signed Homestead closure",
        spots: [
          dnrSpot(
            "betsie_homestead",
            "Homestead Dam Access",
            44.59630999,
            -86.07913487,
            ["carry_in", "shore_fishing"],
            "Gravel access with timber steps; Recreation Passport required.",
            "Seasonal signed fishing closures around the barrier are mandatory. The listed access does not permit fishing inside a closure.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
        ],
      },
    ],
  },
  platte: {
    riverId: "platte",
    riverName: "Platte River",
    supportedStates: ["MI"],
    orientationNote:
      "The two sections cover the complete supported lower-river corridor. Guidance stops at the downstream edge of every signed Lower Platte River Weir closure; Honor and the river above Platte Lake are excluded.",
    sections: [
      {
        id: "platte_lower_access",
        foundationReachIds: ["platte_lower_entry"],
        eligibleSpecies: ["steelhead"],
        position: "lower",
        rangeLabel: "Platte River Point to El Dorado",
        spots: [
          namedSpot(
            "platte_river_point",
            "Platte River Point Water Access",
            "Platte River Point, Sleeping Bear Dunes National Lakeshore, MI",
            ["boat_ramp", "carry_in", "walk_in"],
            "National Park Service paved trailer launch and public river access at the lower-river endpoint near Platte Bay.",
            "National Park Service",
            NPS_PLATTE_ACCESS,
            "Lake Michigan surf, river current, ice, sand and seasonal park operations can change launch conditions. Confirm current park notices before travel.",
            "2026-09-25",
          ),
          namedSpot(
            "platte_el_dorado",
            "El Dorado Public Put-In",
            "El Dorado public put-in, Platte River, Sleeping Bear Dunes National Lakeshore, MI",
            ["carry_in", "walk_in"],
            "National Park Service identifies El Dorado as a public put-in on the lower Platte, roughly a one-mile float upstream of Platte River Point.",
            "National Park Service",
            NPS_PLATTE_ACCESS,
            "Use the signed public approach only. A launch listing does not establish shore access, safe winter wading, or permission across neighboring land.",
            "2026-09-25",
          ),
        ],
      },
      {
        id: "platte_weir_access",
        foundationReachIds: ["platte_weir_approach"],
        eligibleSpecies: ["steelhead"],
        position: "upper",
        rangeLabel: "El Dorado to the signed Lower Weir closure",
        spots: [
          namedSpot(
            "platte_fish_weir_access",
            "Fish Weir Carry-In Access",
            "Platte River Fish Weir access, Sleeping Bear Dunes National Lakeshore, MI",
            ["carry_in", "walk_in"],
            "National Park Service identifies Fish Weir as a designated vessel-launch location; the carry is approximately one-quarter mile.",
            "National Park Service",
            NPS_SLEEPING_BEAR_COMPENDIUM,
            "Fishing is closed within 300 feet whenever the Lower Platte River Weir is installed. Current signs define the boundary; this access listing never authorizes fishing inside it or passing the structure.",
            "2026-09-25",
            "Open the current Superintendent's Compendium and find the designated Platte River vessel launches, including Fish Weir; then obey every posted DNR weir closure.",
          ),
        ],
      },
    ],
  },
  pere_marquette: {
    riverId: "pere_marquette",
    riverName: "Pere Marquette River",
    orientationNote:
      "Sections follow the public River Run orientation from Pere Marquette Lake to M-37.",
    sections: [
      {
        id: "pm_lower",
        foundationReachIds: ["pm_lower_mainstem"],
        position: "lower",
        rangeLabel: "Pere Marquette Lake to Scottville",
        spots: [
          dnrSpot(
            "pm_us31",
            "US-31 Access",
            43.92758573,
            -86.41686463,
            ["boat_ramp"],
            "Gravel public launch; Recreation Passport required.",
            undefined,
            PM_DNR_MAP,
          ),
          dnrSpot(
            "pm_scottville",
            "Scottville Riverside Park",
            43.94521842,
            -86.28206387,
            ["boat_ramp", "shore_fishing"],
            "Municipal paved public access; observe park rules and posted hours.",
          ),
        ],
      },
      {
        id: "pm_middle",
        foundationReachIds: ["pm_middle_mainstem"],
        position: "middle",
        rangeLabel: "Scottville to Maple Leaf",
        spots: [
          namedSpot(
            "pm_custer",
            "Custer Weir & Boat Launch",
            "Custer Weir & Boat Launch, Custer, MI",
            ["boat_ramp", "shore_fishing"],
            "Township-owned public access with two paved launches, parking and fishing access.",
            "Michigan Water Trails / Custer Township",
            "https://www.michiganwatertrails.org/location.asp?aid=1206&ait=av",
            undefined,
            "2026-09-08",
          ),
          sourcedCoordinateSpot(
            "pm_indian_bridge",
            "Indian Bridge River Access",
            43.93706,
            -86.18209,
            ["boat_ramp", "shore_fishing"],
            "Public river access at the downstream end of the seasonally permitted Forest Service float reach.",
            "U.S. Forest Service / Michigan Water Trails",
            "https://www.michiganwatertrails.org/location.asp?aid=1207&ait=av",
            "Seasonal watercraft permit rules apply; verify current fishing regulations for this reach.",
          ),
          dnrSpot(
            "pm_walhalla",
            "Walhalla Road Bridge",
            43.93290575,
            -86.11548574,
            ["boat_ramp"],
            "Gravel public launch; Recreation Passport required.",
            undefined,
            PM_DNR_MAP,
          ),
          namedSpot(
            "pm_maple_leaf",
            "Maple Leaf Angler Access",
            "Maple Leaf Angler Access, Pere Marquette River, Michigan",
            ["walk_in", "shore_fishing"],
            "Forest Service walk-in fishing access with designated parking at the middle/upper section boundary.",
            "U.S. Forest Service",
            PM_FOREST_SERVICE_PLAN,
            "Use only the signed access trails; dispersed camping is not permitted at this site.",
            "2026-09-08",
            "In Table 5, find access site 16, “Maple Leaf,” and its walk-in-access description.",
          ),
        ],
      },
      {
        id: "pm_upper",
        foundationReachIds: ["pm_upper_mainstem"],
        position: "upper",
        rangeLabel: "Maple Leaf to M-37",
        spots: [
          namedSpot(
            "pm_upper_branch",
            "Upper Branch Bridge Landing",
            "Upper Branch Bridge Landing, Pere Marquette River, Michigan",
            ["boat_ramp", "carry_in"],
            "Forest Service watercraft access with separate canoe and back-in boat launches.",
            "U.S. Forest Service",
            PM_FOREST_SERVICE_PLAN,
            "Seasonal watercraft permits and site fees may apply; use only the signed public launch.",
            "2026-09-08",
            "In Table 5, find access site 12, “Upper Branch Bridge Landing,” and its two launch types.",
          ),
          namedSpot(
            "pm_sulak",
            "Sulak River Access",
            "Sulak River Access, Pere Marquette River, Michigan",
            ["boat_ramp", "shore_fishing", "wade_access"],
            "Public watercraft access used for both boat and wade fishing in the national scenic corridor.",
            "U.S. Forest Service / Michigan DNR",
            PM_FOREST_SERVICE_PLAN,
            "Seasonal watercraft permits, site fees and posted camping rules may apply.",
            "2026-09-08",
            "In Table 5, find access site 11, “Sulak,” and its boat- and wade-fishing description.",
          ),
          namedSpot(
            "pm_rainbow_rapids",
            "Rainbow Rapids Access",
            "Rainbow Rapids Boat Launch Access, Baldwin, MI",
            ["shore_fishing", "carry_in"],
            "Forest Service river access and parking area in the national scenic corridor.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/rainbow-rapids-boat-launch",
          ),
          namedSpot(
            "pm_bowman_bridge",
            "Bowman Bridge River Access",
            "Bowman Bridge Campground and River Access, Baldwin, MI",
            ["shore_fishing", "boat_ramp", "walk_in"],
            "Forest Service campground and river access popular with anglers and paddlers.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/bowman-bridge-river-access",
            "Campground or day-use fees and seasonal watercraft permits may apply.",
          ),
          namedSpot(
            "pm_rosebush",
            "Rosebush Bend Angler Access",
            "Rosebush Bend Angler Access, Pere Marquette River, Michigan",
            ["walk_in", "shore_fishing"],
            "Designated Forest Service walk-in fishing access with public parking.",
            "U.S. Forest Service",
            PM_FOREST_SERVICE_PLAN,
            undefined,
            "2026-09-08",
            "In Table 5, find access site 8, “Rosebush Bend Angler Access,” and its walk-in-fishing description.",
          ),
          sourcedCoordinateSpot(
            "pm_gleasons",
            "Gleason's Landing",
            43.871557,
            -85.921563,
            ["shore_fishing", "boat_ramp"],
            "Forest Service campground and launch with riverside angler trails.",
            "U.S. Forest Service — Gleason's Landing",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/gleasons-landing-campground",
            "Seasonal watercraft permits and site fees may apply.",
          ),
          sourcedCoordinateSpot(
            "pm_claybanks",
            "Claybanks River Access",
            43.870053,
            -85.883319,
            ["shore_fishing", "carry_in"],
            "Forest Service corridor access; use the signed public entrance.",
            "U.S. Forest Service — Claybanks Campground",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/claybanks-campground",
          ),
          sourcedCoordinateSpot(
            "pm_green_cottage",
            "Green Cottage Access",
            43.860551,
            -85.881054,
            ["shore_fishing", "carry_in"],
            "Forest Service river access with improved steps and angler entry.",
            "U.S. Forest Service — Green Cottage River Access",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/green-cottage-river-access",
          ),
          sourcedCoordinateSpot(
            "pm_72nd_angler",
            "72nd Street Angler Trail",
            43.857719,
            -85.87164,
            ["shore_fishing", "walk_in"],
            "Designated Forest Service angler trail and fishing access.",
            "U.S. Forest Service — 72nd St. Angler Access",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/72nd-st-angler-access",
            "Special tackle and catch-and-release rules apply in this reach; verify current regulations.",
          ),
          dnrSpot(
            "pm_m37",
            "M-37 Bridge Access",
            43.85738094,
            -85.85035403,
            ["boat_ramp", "shore_fishing"],
            "Paved public access at the River Run upstream endpoint; Recreation Passport required.",
            undefined,
            PM_DNR_MAP,
          ),
        ],
      },
    ],
  },
  muskegon: {
    riverId: "muskegon",
    riverName: "Muskegon River",
    orientationNote:
      "Public entrances are grouped from Muskegon Lake upstream to Croton Dam. Shore suitability is stated only where DNR identifies it.",
    sections: [
      {
        id: "muskegon_lower",
        foundationReachIds: ["muskegon_lake_to_m120"],
        position: "lower",
        rangeLabel: "Muskegon Lake to M-120",
        spots: [
          dnrSpot(
            "muskegon_sheridan",
            "Sheridan Road",
            43.260393,
            -86.1837306,
            ["boat_ramp"],
            "State game-area gravel ramp and parking.",
            "DNR describes the entrance drive and launch area as poor; inspect conditions before entering.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_mill_iron",
            "Mill Iron Road End",
            43.268893,
            -86.1504711,
            ["boat_ramp"],
            "Gravel ramp with roadside parking for roughly eight vehicle/trailer combinations.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_holton_duck",
            "Holton-Duck Lake Road",
            43.2979916,
            -86.0789742,
            ["boat_ramp", "shore_fishing"],
            "State game-area dirt entrance with boat and shore access.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_maple_island",
            "Maple Island Access",
            43.318397,
            -86.033468,
            ["boat_ramp", "carry_in"],
            "Gravel public access; current local fee and Recreation Passport requirements may apply.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
        ],
      },
      {
        id: "muskegon_middle",
        foundationReachIds: ["muskegon_m120_to_newaygo"],
        position: "middle",
        rangeLabel: "M-120 to Newaygo",
        spots: [
          dnrSpot(
            "muskegon_bridgeton",
            "Bridgeton Township Park",
            43.346871,
            -85.9397569,
            ["boat_ramp", "carry_in", "fishing_platform"],
            "Municipal launch with two carry-downs; local daily or annual fee posted.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_anderson",
            "Anderson Flats",
            43.388805,
            -85.828582,
            ["boat_ramp"],
            "Dirt parking and concrete ramp below Newaygo.",
            "Felch Street has a steep grade; the site can flood seasonally.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_bridge",
            "Bridge Street Access",
            43.415229,
            -85.811405,
            ["boat_ramp", "shore_fishing"],
            "DNR launch with a small shore-fishing area in Newaygo.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_riverfront",
            "Newaygo Riverfront Park",
            43.417953,
            -85.806805,
            ["shore_fishing", "walk_in"],
            "City park walkway provides shore access between Bridge Street and M-37.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_henning",
            "Henning Park",
            43.418988,
            -85.789999,
            ["boat_ramp", "shore_fishing"],
            "County park with paved ramp and shore access upstream and downstream; park fee may apply.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
        ],
      },
      {
        id: "muskegon_upper",
        foundationReachIds: ["muskegon_croton_tailwater"],
        position: "upper",
        rangeLabel: "Newaygo to Croton Dam",
        spots: [
          dnrSpot(
            "muskegon_croton_drive",
            "Croton Drive Walk-In",
            43.42587,
            -85.7723869,
            ["walk_in", "shore_fishing"],
            "Half-mile dirt walking path to public river frontage.",
            "The route drops roughly 100 feet over hills; this is not an easy-access site.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_high_rollway",
            "High Rollway / Thornapple Street",
            43.414845,
            -85.719017,
            ["boat_ramp", "shore_fishing"],
            "Public launch with roughly a quarter-mile of shore access downstream.",
            undefined,
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_72nd",
            "72nd Street Walk-In",
            43.422816,
            -85.6950964,
            ["walk_in", "shore_fishing"],
            "Walk-in access with a roughly quarter-mile path from the parking area.",
            "The final two-track is very rough and may be impassable when wet.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_pine",
            "Pine Street Access",
            43.423439,
            -85.675479,
            ["boat_ramp", "shore_fishing", "wade_access"],
            "DNR launch with a small shore/wade area.",
            "The Muskegon is large and swift; DNR advises that wading is generally limited to river edges.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
          dnrSpot(
            "muskegon_besemer",
            "Charles Besemer River Park",
            43.435561,
            -85.66678,
            ["boat_ramp", "shore_fishing", "fishing_platform", "walk_in"],
            "Croton Dam-area public access with paved launch, barrier-free path, fishing platform and public-land trail.",
            "Dam-safety boundaries and posted closures control. The boat ramp is steep.",
            DNR_CENTRAL_FISHERIES_SOURCE,
          ),
        ],
      },
    ],
  },
  white: {
    riverId: "white",
    riverName: "White River",
    orientationNote:
      "Lower, Middle and Upper section boundaries use recognizable landmarks because public access is uneven. The lake-run corridor ends below Hesperia Dam; private liveries and upstream landings are excluded.",
    sections: [
      {
        id: "white_lower",
        foundationReachIds: ["white_lower_river"],
        position: "lower",
        rangeLabel: "White Lake to Fruitvale Road",
        spots: [
          {
            id: "white_covell",
            name: "Covell Park",
            latitude: 43.41379,
            longitude: -86.35087,
            accessKinds: ["shore_fishing", "boat_ramp", "walk_in"],
            detail:
              "Municipal park at 124 Hanson Street with small-boat launch, fishing bridge, parking and public restroom.",
            sourceLabel: "Michigan Water Trails / City of Whitehall",
            sourceUrl:
              "https://www.michiganwatertrails.org/location.asp?aid=160&ait=av",
            sourceLocator:
              "The linked Michigan Water Trails page names Covell Park and lists its address and public amenities.",
            verifiedOn: "2026-08-30",
          },
          namedSpot(
            "white_lions",
            "Lions Park Access",
            "132 E Hanson Street, Whitehall, MI 49461",
            ["carry_in", "walk_in"],
            "City park carry-in access with an accessible boardwalk, stairway and floating docks on the White River.",
            "Michigan Water Trails / City of Whitehall",
            "https://www.michiganwatertrails.org/location.asp?aid=203&ait=av",
            "The shoreline is soft and heavily vegetated; use the designated launch rather than treating the bank as wade access.",
            "2026-09-08",
          ),
        ],
      },
      {
        id: "white_forest",
        foundationReachIds: ["white_forest_corridor"],
        position: "middle",
        rangeLabel: "Fruitvale Road to Pines Point",
        spots: [
          namedSpot(
            "white_hilts",
            "Hilt's Landing",
            "Hilt's Landing, White River, Montague, MI",
            ["carry_in"],
            "Named public river access on the official White River Water Trail map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_diamond",
            "Diamond Point Access",
            "Diamond Point Access and Campground, White River, MI",
            ["shore_fishing", "carry_in"],
            "Public campground access identified for wade-in fishing on the corridor map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_sischo",
            "Sischo Bayou River Access",
            "Sischo Bayou River Access, White River, MI",
            ["carry_in"],
            "Named public access on the official corridor map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_podunk",
            "Podunk Launch",
            "Podunk Launch, White River, Michigan",
            ["carry_in"],
            "Named public launch on the official White River corridor map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_pines",
            "Pines Point Access",
            "Pines Point Campground, Hesperia, MI",
            ["shore_fishing", "wade_access", "carry_in"],
            "Forest Service campground/access identified for wade-in fishing.",
            "Newaygo County Tourism Council / U.S. Forest Service",
            WHITE_RIVER_MAP,
          ),
        ],
      },
      {
        id: "white_upper",
        foundationReachIds: ["white_upper_accessible_corridor"],
        position: "upper",
        rangeLabel: "Pines Point to Hesperia Dam",
        spots: [
          namedSpot(
            "white_st_hubert",
            "St. Hubert Angler Parking",
            "St Hubert Angler Parking, Hesperia, MI",
            ["walk_in", "shore_fishing"],
            "Designated angler parking shown on the official corridor map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_taylor",
            "Taylor Bridge Landing",
            "Taylor Bridge Landing, Hesperia, MI",
            ["carry_in", "shore_fishing"],
            "Named public landing on the official corridor map.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
          ),
          namedSpot(
            "white_weaver",
            "Vida Weaver Park Access",
            "Vida Weaver Park, Hesperia, MI",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "Public park access near Hesperia; follow park and dam-area signs.",
            "Newaygo County Tourism Council water-trail map",
            WHITE_RIVER_MAP,
            "Do not enter posted dam or private-property areas.",
          ),
        ],
      },
    ],
  },
  big_manistee: {
    riverId: "big_manistee",
    riverName: "Big Manistee River",
    orientationNote:
      "Only the migratory corridor below Tippy Dam is included; similarly named upper-Manistee sites are excluded.",
    sections: [
      {
        id: "manistee_lower",
        foundationReachIds: ["big_manistee_bear_creek_to_m55"],
        position: "lower",
        rangeLabel: "M-55 to Bear Creek",
        spots: [
          namedSpot(
            "manistee_rainbow",
            "Rainbow Bend",
            "Rainbow Bend Manistee River Access, Michigan",
            ["boat_ramp", "shore_fishing"],
            "Forest Service public river access in the lower migratory corridor.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/rainbow-bend-river-access",
          ),
          namedSpot(
            "manistee_udell",
            "Udell Rollways River Access",
            "Udell Rollways Manistee River Access, Michigan",
            ["shore_fishing", "walk_in"],
            "Forest Service public access in the lower national recreation river corridor.",
            "U.S. Forest Service — Udell Rollways Day Use Area",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/udell-rollways-day-use-area",
          ),
        ],
      },
      {
        id: "manistee_middle",
        foundationReachIds: ["big_manistee_high_bridge_to_bear_creek"],
        position: "middle",
        rangeLabel: "Bear Creek to High Bridge",
        spots: [
          namedSpot(
            "manistee_bear",
            "Bear Creek Access",
            "Bear Creek Manistee River Access, Michigan",
            ["boat_ramp", "shore_fishing"],
            "Public access at the middle/lower orientation marker.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/bear-creek-river-access",
          ),
          namedSpot(
            "manistee_blacksmith",
            "Blacksmith Bayou",
            "Blacksmith Bayou Manistee River Access, Michigan",
            ["boat_ramp", "shore_fishing"],
            "Forest Service public access between Bear Creek and High Bridge.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/blacksmith-bayou-river-access",
          ),
          namedSpot(
            "manistee_high_bridge",
            "High Bridge Access",
            "High Bridge Manistee River Access, Brethren, MI",
            ["boat_ramp", "shore_fishing"],
            "Forest Service public landing at the middle/upper orientation marker.",
            "U.S. Forest Service",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/high-bridge-river-access",
          ),
        ],
      },
      {
        id: "manistee_upper",
        foundationReachIds: ["big_manistee_tippy_tailwater"],
        position: "upper",
        rangeLabel: "High Bridge to Tippy Dam",
        spots: [
          namedSpot(
            "manistee_sawdust",
            "Sawdust Hole River Access",
            "Sawdust Hole Manistee River Access, Michigan",
            ["boat_ramp", "shore_fishing"],
            "Forest Service public river access upstream from High Bridge.",
            "U.S. Forest Service — Sawdust Hole River Access",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/sawdust-hole-river-access",
          ),
          namedSpot(
            "manistee_suicide_bend",
            "Suicide Bend River Access",
            "Suicide Bend Manistee River Access, Michigan",
            ["carry_in", "shore_fishing"],
            "Forest Service fishing access upstream from High Bridge in the Tippy Dam reach.",
            "U.S. Forest Service — Suicide Bend Fishing Access",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/suicide-bend-fishing-access",
          ),
          namedSpot(
            "manistee_tunk_hole",
            "Tunk Hole River Access",
            "Tunk Hole Manistee River Access, Michigan",
            ["carry_in", "shore_fishing"],
            "Forest Service angler access upstream from High Bridge in the Tippy Dam reach.",
            "U.S. Forest Service — Tunk Hole Angler Access",
            "https://www.fs.usda.gov/r09/huron-manistee/recreation/tunk-hole-angler-access",
          ),
          dnrSpot(
            "manistee_tippy_lower",
            "Tippy Dam Recreation Area — Lower Access",
            44.25985169,
            -85.9432359,
            ["boat_ramp", "shore_fishing", "walk_in"],
            "Paved public access below Tippy Dam; Recreation Passport required.",
            "Dam-safety boundaries, special river regulations and posted closures control.",
          ),
        ],
      },
    ],
  },
  st_joseph: {
    riverId: "st_joseph",
    riverName: "St. Joseph River",
    supportedStates: ["MI"],
    orientationNote:
      "This Michigan inventory stops at the state line. Indiana access is not included in this release.",
    sections: [
      {
        id: "stjoe_lower",
        foundationReachIds: ["st_joseph_lower_michigan"],
        position: "lower",
        rangeLabel: "Lake Michigan to Berrien Springs",
        spots: [
          namedSpot(
            "stjoe_silver_beach",
            "Silver Beach South Pier Access",
            "Silver Beach County Park, St Joseph, MI",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "County park walkway provides public access to the South Pier at the river mouth.",
            "Berrien County Parks",
            "https://www.berriencounty.org/444/Fishing-Access",
            "The pier is an unguarded navigation structure. Stay off during storms, ice and high seas.",
          ),
          namedSpot(
            "stjoe_tiscornia",
            "Tiscornia North Pier Access",
            "80 Ridgeway Street, St Joseph, MI 49085",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "City park provides public access to the north pier and lighthouse at the river mouth.",
            "Berrien County Parks / City of St. Joseph",
            "https://www.berriencounty.org/1295/Silver-Beach-County-Park",
            "The pier is an exposed navigation structure. Stay off during storms, ice and high seas; seasonal parking fees apply.",
            "2026-09-08",
          ),
          namedSpot(
            "stjoe_marina_island",
            "Marina Island City Boat Launch",
            "282 Anchor's Court, St Joseph, MI 49085",
            ["boat_ramp"],
            "Municipal public launch on Marina Island with river access near the harbor mouth.",
            "City of St. Joseph",
            "https://www.sjcity.com/842/West-Basin-Marina",
            "Daily or seasonal launch parking fees apply; harbor and no-wake rules control.",
            "2026-09-08",
          ),
          namedSpot(
            "stjoe_paddler_park",
            "Paddler Park at East Basin",
            "213 Upton Dr, St Joseph, MI 49085",
            ["carry_in", "shore_fishing"],
            "City water-trail access with carry-in launch and fishing near the river mouth.",
            "City of St. Joseph / Southwest Michigan",
            "https://swmichigan.org/member/paddler-park-at-east-basin",
          ),
          dnrSpot(
            "stjoe_benton",
            "Benton Harbor Access",
            42.10404914,
            -86.46531246,
            ["boat_ramp"],
            "Public river launch in Benton Harbor.",
          ),
          dnrSpot(
            "stjoe_riverview",
            "Riverview Drive Carry-In",
            42.10716603,
            -86.46490044,
            ["carry_in"],
            "Municipal carry-down with city parking; built in 2022.",
          ),
          namedSpot(
            "stjoe_yarborough",
            "Charles Yarborough Park",
            "Charles Yarborough Park, Benton Harbor, MI",
            ["shore_fishing", "walk_in"],
            "Free municipal shore-fishing access on Riverview Drive.",
            "City of Benton Harbor / Southwest Michigan",
            "https://swmichigan.org/member/benton-harbor-parks",
          ),
          namedSpot(
            "stjoe_riverview_park",
            "Riverview Park",
            "2927 Niles Road, St Joseph, MI",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "City park with riverbank fishing, launch, trails and dawn-to-dusk access.",
            "City of St. Joseph",
            "https://swmichigan.org/member/riverview-park",
          ),
          dnrSpot(
            "stjoe_jasper",
            "Jasper Dairy Road",
            42.01097975,
            -86.39137161,
            ["boat_ramp"],
            "Public river launch listed in the state inventory.",
          ),
        ],
      },
      {
        id: "stjoe_middle",
        foundationReachIds: [
          "st_joseph_middle_michigan",
          "st_joseph_niles",
        ],
        position: "upper",
        rangeLabel: "Berrien Springs to the Michigan–Indiana line",
        spots: [
          {
            id: "stjoe_shamrock",
            name: "Shamrock Park",
            latitude: 41.954012,
            longitude: -86.335829,
            accessKinds: ["boat_ramp", "shore_fishing"],
            detail:
              "Village-owned year-round concrete launch and bank access near Berrien Springs Dam; use fee applies.",
            caution:
              "Stay outside dam-safety boundaries and follow all posted fish-ladder restrictions.",
            sourceLabel:
              "Michigan DNR Trout Trails / Village of Berrien Springs",
            sourceUrl:
              "https://www.dnr.state.mi.us/publications/pdfs/ArcGISOnline/StoryMaps/fish_troutTrails/PDFs/TT2015119.pdf",
            sourceLocator:
              "The linked Michigan DNR Trout Trail sheet names Shamrock Park and documents the public fishing access.",
            verifiedOn: "2026-08-30",
          },
          namedSpot(
            "stjoe_fishermans_haven",
            "Fisherman's Haven",
            "Fisherman's Haven, Berrien Springs, MI",
            ["shore_fishing", "carry_in"],
            "Public shoreline and carry-in access below Lake Chapin Dam.",
            "Village of Berrien Springs",
            "https://www.villageofberriensprings.com/spring-in-berrien-springs/",
            "Follow the paved entrance and signed public boundary; dam-safety restrictions control.",
          ),
          dnrSpot(
            "stjoe_buchanan",
            "Buchanan Access",
            41.85720229,
            -86.35708009,
            ["boat_ramp"],
            "Public river launch in Buchanan.",
          ),
          namedSpot(
            "stjoe_niles_marmont",
            "Marmont Street Access",
            "Marmont Street St Joseph River Access, Niles, MI",
            ["boat_ramp", "shore_fishing"],
            "City-documented public boat ramp at Marmont Street and River Street, with supporting infrastructure including a fishing pier.",
            "City of Niles Community Recreation Plan",
            NILES_RECREATION_PLAN,
          ),
          namedSpot(
            "stjoe_niles_river_park",
            "Riverfront Park South Access",
            "Riverfront Park South, Niles, MI",
            ["carry_in", "shore_fishing"],
            "City-documented public carry-down access for canoes and kayaks with supporting infrastructure.",
            "City of Niles Community Recreation Plan",
            NILES_RECREATION_PLAN,
          ),
          namedSpot(
            "stjoe_niles_bond",
            "Bond Street Access",
            "Bond Street St Joseph River Access, Niles, MI",
            ["boat_ramp"],
            "City-documented public unimproved boating access for trailered boats, without a formal launch ramp.",
            "City of Niles Community Recreation Plan",
            NILES_RECREATION_PLAN,
          ),
        ],
      },
    ],
  },
  grand: {
    riverId: "grand",
    riverName: "Grand River",
    orientationNote:
      "The Grand has many public launches. Upper access beyond Webber is for Coho and Steelhead only; Chinook River Run guidance stops at Webber Dam. Access names do not imply bank-fishing or safe wading.",
    sections: [
      {
        id: "grand_lower",
        foundationReachIds: ["grand_lower"],
        position: "lower",
        rangeLabel: "Grand Haven to Sixth Street",
        spots: [
          namedSpot(
            "grand_grand_haven_state_park",
            "Grand Haven State Park Pier & Boardwalk",
            "1001 S Harbor Drive, Grand Haven, MI 49417",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "State park pier and boardwalk fishing access at the mouth of the Grand River.",
            "Michigan DNR — Grand Haven State Park",
            "https://www.michigan.gov/recsearch/parks/grandhaven",
            "The pier is exposed to Lake Michigan weather and waves; Recreation Passport and posted safety restrictions apply.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_ottawa_sands",
            "Ottawa Sands — Sag Kayak Launch",
            "18280 North Shore Drive, Ferrysburg, MI 49409",
            ["carry_in", "walk_in"],
            "County park with a universally accessible kayak launch on the Sag of the Grand River, paved parking and restrooms.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/ottawa-sands/",
            "This is carry-in access to the Sag, not a trailered launch or general shore-fishing claim. Inland-lake boating is prohibited and separate lake fishing restrictions apply.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_connor_bayou",
            "Connor Bayou",
            "12945 North Cedar Drive, Grand Haven, MI 49417",
            ["carry_in", "fishing_platform", "shore_fishing", "walk_in"],
            "County park with an accessible canoe/kayak launch and accessible fishing dock on nearly a mile of Grand River frontage.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/connor-bayou/",
            undefined,
            "2026-09-08",
          ),
          namedSpot(
            "grand_ottawa_riverside",
            "Riverside Park Boat Launch",
            "10317 North Cedar Drive, Grand Haven, MI 49417",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "County launch and public riverbank fishing along nearly one mile of the south bank.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/riverside-park/",
            "A motor-vehicle permit is required at the boat launch from Memorial Day weekend through Labor Day.",
            "2026-09-08",
          ),
          dnrSpot("grand_indian", "Indian Channel", 43.03227719, -86.14577446, [
            "boat_ramp",
          ], "Gravel public launch; Recreation Passport required."),
          dnrSpot(
            "grand_robinson",
            "Robinson Access",
            43.03972224,
            -86.08389022,
            ["boat_ramp"],
            "Gravel public launch; Recreation Passport required.",
          ),
          namedSpot(
            "grand_bass_104th",
            "Bass River — 104th Avenue Launch",
            "104th Avenue and Bass River Road, Allendale, MI",
            ["boat_ramp"],
            "Gravel state launch providing access to the south bank of the Grand River through Max Lake.",
            "Michigan DNR — Bass River Recreation Area",
            "https://www.michigan.gov/recsearch/parks/bassriver",
            "Recreation Passport and posted hours apply.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_bass_lincoln",
            "Bass River — Lincoln Street Launch",
            "Lincoln Street and South Cedar Drive, Allendale, MI",
            ["boat_ramp"],
            "State boating access with a courtesy pier on the south bank of the Grand River.",
            "Michigan DNR — Bass River Recreation Area",
            "https://www.michigan.gov/recsearch/parks/bassriver",
            "Recreation Passport and posted hours apply.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_bur_oak",
            "Bur Oak Landing",
            "East entrance near 13500 90th Avenue; west entrance near 9170 Oriole Drive, Coopersville, MI",
            ["shore_fishing", "walk_in"],
            "County open space with two small public parking areas, fishing and 1.4 miles of Grand River frontage.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/bur-oak-landing/",
            "There are no designated trails, restrooms or ADA-accessible amenities. Expect off-trail wetland and floodplain terrain; hunting is allowed, so check seasons and posted rules.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_eastmanville",
            "Eastmanville Bayou",
            "13507 68th Avenue, Allendale, MI 49401",
            ["boat_ramp", "carry_in", "shore_fishing", "walk_in"],
            "County access with a small-boat launch, accessible canoe/kayak launch and fishing on Grand River frontage.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/eastmanville-bayou/",
            "This open-space property permits hunting; remain alert during open seasons and follow posted rules.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_deer_creek",
            "Deer Creek Park",
            "13426 60th Avenue, Coopersville, MI 49404",
            ["boat_ramp", "carry_in", "shore_fishing"],
            "County park at Deer Creek with fishing and a launch for small boats and canoes into the Grand River.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/deer-creek-park/",
            "The launch is limited to small boats and canoes.",
            "2026-09-08",
          ),
          namedSpot(
            "grand_grand_ravines",
            "Grand Ravines",
            "9920 42nd Avenue, Jenison, MI 49428",
            ["carry_in", "shore_fishing", "walk_in"],
            "County park with a public kayak launch, fishing and a half-mile of Grand River frontage.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/grand-ravines/",
            "Use the north access for the kayak launch and check current seasonal parking-lot status.",
            "2026-09-08",
          ),
          sourcedCoordinateSpot(
            "grand_grandriverpark",
            "Grand River Park",
            42.94450465,
            -85.85465797,
            ["boat_ramp", "carry_in"],
            "County park with a public boat launch and accessible canoe/kayak launch; posted park hours apply.",
            "Ottawa County Parks",
            "https://miottawa.org/park-locations/grand-river-park/",
          ),
          dnrSpot(
            "grand_grandville",
            "Grandville Access",
            42.91301832,
            -85.76817979,
            ["boat_ramp", "carry_in"],
            "Municipal gravel public access; park rules apply.",
          ),
          dnrSpot("grand_johnson", "Johnson Park", 42.93025932, -85.75635125, [
            "boat_ramp",
          ], "County gravel public launch."),
        ],
      },
      {
        id: "grand_middle",
        foundationReachIds: ["grand_middle_passage"],
        position: "middle",
        rangeLabel: "Sixth Street to Webber Dam",
        spots: [
          sourcedCoordinateSpot(
            "grand_riverside2",
            "Riverside Park River Access",
            43.0194346,
            -85.66280288,
            ["carry_in"],
            "Municipal accessible kayak launch and public river access above Sixth Street; posted park hours apply.",
            "City of Grand Rapids Parks & Recreation",
            "https://www.grandrapidsmi.gov/departments/parks-recreation/recreation/kayaking/",
          ),
          dnrSpot(
            "grand_rogue",
            "Rogue River Mouth",
            43.06312097,
            -85.58514776,
            ["boat_ramp"],
            "Two-lane gravel launch above Sixth Street; Recreation Passport required.",
            "Site may flood in spring.",
          ),
          dnrSpot(
            "grand_knapp",
            "Knapp Street Bridge",
            43.00552729,
            -85.54169763,
            ["boat_ramp"],
            "Gravel public launch above Sixth Street; Recreation Passport required.",
            "Site may flood in spring.",
          ),
          dnrSpot(
            "grand_ada",
            "Ada Access",
            42.95590346,
            -85.47664864,
            [
              "boat_ramp",
            ],
            "Gravel public launch above Sixth Street; Recreation Passport required.",
          ),
          dnrSpot(
            "grand_saranac",
            "Saranac Access",
            42.93276619,
            -85.21466662,
            ["boat_ramp"],
            "Municipal paved public launch.",
          ),
          dnrSpot(
            "grand_riverside",
            "Riverside Drive",
            42.95965071,
            -85.13047872,
            ["carry_in"],
            "DNR carry-down with nearby parking; Recreation Passport and posted hours apply.",
          ),
          dnrSpot(
            "grand_ionia",
            "Ionia Fairground",
            42.97391498,
            -85.07047239,
            ["boat_ramp"],
            "Municipal launch reached through the fairgrounds; check event and gate access.",
          ),
          dnrSpot("grand_lyons", "Lyons Access", 42.97757735, -84.94168379, [
            "boat_ramp",
          ], "Municipal grass/soil public launch."),
          dnrSpot(
            "grand_webber",
            "Webber Impoundment Access",
            42.95395555,
            -84.90492931,
            ["boat_ramp"],
            "DNR-operated gravel launch on leased Consumers Energy property; Recreation Passport required.",
            "Dam boundaries and posted energy-company rules control.",
          ),
        ],
      },
      {
        id: "grand_upper",
        foundationReachIds: ["grand_upper_accessible"],
        position: "upper",
        rangeLabel: "Webber Dam to Moores Park",
        eligibleSpecies: ["coho_salmon", "steelhead"],
        spots: [
          dnrSpot(
            "grand_towner",
            "Towner Road",
            42.82365995,
            -84.93126322,
            ["walk_in"],
            "State game-area gravel access.",
            "A posted gate closes the site February through April.",
          ),
          dnrSpot("grand_jaycee", "Jaycee Park", 42.75043451, -84.73966619, [
            "boat_ramp",
            "carry_in",
          ], "Municipal paved launch and accessible carry-down."),
          sourcedCoordinateSpot(
            "grand_fitzgerald",
            "Fitzgerald Park Dam Portage",
            42.76271608,
            -84.76242817,
            ["carry_in", "fishing_platform"],
            "County-managed dam portage with upstream dock and downstream natural path; posted hours apply.",
            "Eaton County Parks",
            "https://www.eatoncounty.org/Facilities/Facility/Details/Fitzgerald-Park-4",
            "Use the signed portage and remain outside dam-safety boundaries.",
          ),
          dnrSpot(
            "grand_moores",
            "Moores Park",
            42.71788604,
            -84.56173205,
            ["carry_in"],
            "Municipal carry-down at the River Run endpoint; posted 8 a.m.–dusk hours.",
            "Dam-safety boundaries and species-specific River Run endpoints control.",
          ),
        ],
      },
    ],
  },
  milwaukee: {
    riverId: "milwaukee",
    riverName: "Milwaukee River",
    orientationNote:
      "Sections match the River Run corridor from Lake Michigan to Bridge Street Dam. Only named public river-access properties are included; the signed Kletzsch fish-passage refuge is closed year-round.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "milwaukee_harbor_downtown",
        foundationReachIds: ["milwaukee_harbor_downtown"],
        position: "lower",
        rangeLabel: "Lake Michigan to North Avenue",
        spots: [
          sourceMappedSpot(
            "milwaukee_caesars",
            "Caesar's Park",
            ["shore_fishing", "walk_in"],
            "DNR-documented stream access downstream of North Avenue.",
            "Wisconsin DNR fall shore-fishing guide",
            WI_FALL_FISHING_GUIDE,
            "On page 1 of the linked guide, find item 13, “Milwaukee River at Caesar's Park.”",
          ),
        ],
      },
      {
        id: "milwaukee_urban_greenway",
        foundationReachIds: ["milwaukee_urban_greenway"],
        position: "middle",
        rangeLabel: "North Avenue to Kletzsch Park",
        spots: [
          sourceMappedSpot(
            "milwaukee_riverside",
            "Riverside Park",
            ["shore_fishing", "walk_in"],
            "Public park and greenway access identified on the DNR river-access map.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “Riverside Park.”",
          ),
          sourceMappedSpot(
            "milwaukee_gordon",
            "Gordon Park",
            ["shore_fishing", "walk_in"],
            "Public park access on the urban Milwaukee River corridor.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “Gordon Park.”",
          ),
          sourceMappedSpot(
            "milwaukee_pleasant_valley",
            "Pleasant Valley Park",
            ["shore_fishing", "walk_in"],
            "Public greenway access identified on the DNR river-access map.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “Pleasant Valley Park.”",
          ),
          sourceMappedSpot(
            "milwaukee_kern",
            "Kern Park",
            ["shore_fishing", "wade_access"],
            "DNR-documented stream access with extensive fishable river frontage.",
            "Wisconsin DNR fall shore-fishing guide",
            WI_FALL_FISHING_GUIDE,
            "On page 1 of the linked guide, find item 14, “Milwaukee River at Kern Park.”",
          ),
          sourceMappedSpot(
            "milwaukee_cambridge_woods",
            "Cambridge Woods",
            ["shore_fishing", "walk_in"],
            "Public greenway access identified on the DNR river-access map.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “Cambridge Woods.”",
          ),
          sourceMappedSpot(
            "milwaukee_east_side_trail",
            "East Side Bike Trail",
            ["walk_in"],
            "Public trail access along the lower Urban Greenway corridor.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “East Side Bike Trail.”",
          ),
          sourceMappedSpot(
            "milwaukee_estabrook",
            "Estabrook Park",
            ["shore_fishing", "wade_access"],
            "DNR-documented stream access with extensive fishable river frontage.",
            "Wisconsin DNR fall shore-fishing guide",
            WI_FALL_FISHING_GUIDE,
            "On page 1 of the linked guide, find item 15, “Milwaukee River at Estabrook Park.”",
          ),
          sourceMappedSpot(
            "milwaukee_lincoln",
            "Lincoln Park",
            ["shore_fishing", "walk_in"],
            "Public park access identified on the DNR river-access map.",
            "Wisconsin DNR Milwaukee River Access Sites",
            WI_MILWAUKEE_ACCESS_MAP,
            "On the linked one-page access map, find “Lincoln Park.”",
          ),
        ],
      },
      {
        id: "milwaukee_north_shore",
        foundationReachIds: ["milwaukee_north_shore"],
        position: "upper",
        rangeLabel: "Kletzsch Park to Bridge Street Dam",
        spots: [
          sourceMappedSpot(
            "milwaukee_kletzsch",
            "Kletzsch Park",
            ["shore_fishing", "wade_access"],
            "DNR-documented stream access at the start of the North Shore reach.",
            "Wisconsin DNR fall shore-fishing guide",
            WI_FALL_FISHING_GUIDE,
            "On page 1 of the linked guide, find item 16, “Milwaukee River at Kletzsch Park.”",
            "The signed fish-passage refuge is closed to fishing year-round. Obey refuge boundaries and dam-safety signs.",
          ),
          sourceMappedSpot(
            "milwaukee_molyneux",
            "Molyneux Park",
            ["shore_fishing", "carry_in"],
            "Village riverfront park with fishing access, public parking and a canoe launch.",
            "Village of Thiensville",
            "https://www.village.thiensville.wi.us/Facilities/Facility/Details/Molyneux-Park-1",
            "The linked official facility page lists fishing, parking and canoe access at Molyneux Park.",
          ),
          sourceMappedSpot(
            "milwaukee_thiensville_village",
            "Thiensville Village Park",
            ["shore_fishing", "boat_ramp"],
            "Village riverfront park with shore access and a public boat launch.",
            "Village of Thiensville",
            "https://www.village.thiensville.wi.us/145/Fishing",
            "The linked official fishing page names Village Park and confirms boat and shore access.",
          ),
          sourceMappedSpot(
            "milwaukee_lime_kiln",
            "Lime Kiln Park",
            ["shore_fishing", "carry_in"],
            "Grafton public park with fishing, canoe access and designated parking.",
            "Village of Grafton Parks",
            "https://www.villageofgraftonwi.gov/387/Lime-Kiln-Park",
            "The linked official park page lists fishing, a canoe ramp and public parking at Lime Kiln Park.",
            "Village rules prohibit wading or swimming in the Milwaukee River.",
          ),
        ],
      },
    ],
  },
  sheboygan: {
    riverId: "sheboygan",
    riverName: "Sheboygan River",
    orientationNote:
      "Sections match the River Run corridor from Lake Michigan to Waelderhaus Dam. Named public accesses do not make the surrounding Kohler shoreline public.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "sheboygan_harbor_lower_city",
        foundationReachIds: ["sheboygan_harbor_lower_city"],
        position: "lower",
        rangeLabel: "Lake Michigan to Kiwanis Park",
        spots: [
          sourceMappedSpot(
            "sheboygan_eighth_street",
            "Eighth Street Boat Ramp",
            ["boat_ramp", "shore_fishing"],
            "Public lower-river ramp identified on the Wisconsin DNR access map.",
            "Wisconsin DNR Sheboygan River Access Sites",
            WI_SHEBOYGAN_ACCESS_MAP,
            "On the linked one-page access map, find “Eigth Street Boat Ramp” (the source's spelling).",
          ),
        ],
      },
      {
        id: "sheboygan_urban_river",
        foundationReachIds: ["sheboygan_urban_river"],
        position: "middle",
        rangeLabel: "Kiwanis Park to I-43",
        spots: [
          sourceMappedSpot(
            "sheboygan_kiwanis",
            "Kiwanis Park",
            ["shore_fishing", "fishing_platform", "carry_in"],
            "Public park with extensive river frontage, fishing platforms and carry-in access.",
            "Wisconsin DNR Sheboygan River Access Sites",
            WI_SHEBOYGAN_ACCESS_MAP,
            "On the linked one-page access map, find “Kiwanis Park.”",
          ),
          sourceMappedSpot(
            "sheboygan_esslingen",
            "Esslingen Park",
            ["shore_fishing", "wade_access", "carry_in"],
            "DNR-mapped park access with documented wadable river access upstream and downstream.",
            "Wisconsin DNR Sheboygan River Access Sites",
            WI_SHEBOYGAN_ACCESS_MAP,
            "On the linked one-page access map, find “Esslingen Park.”",
          ),
          sourceMappedSpot(
            "sheboygan_taylor_wayside",
            "Taylor Drive / Indiana Avenue Wayside",
            ["shore_fishing", "walk_in"],
            "Public wayside with improved access from its parking area to the riverbank.",
            "Wisconsin DNR Sheboygan River Access Sites",
            WI_SHEBOYGAN_ACCESS_MAP,
            "On the linked one-page access map, find “Wayside” beside Taylor Drive and County PP.",
          ),
        ],
      },
      {
        id: "sheboygan_kohler",
        foundationReachIds: ["sheboygan_kohler"],
        position: "upper",
        rangeLabel: "I-43 to Waelderhaus Dam",
        spots: [
          sourceMappedSpot(
            "sheboygan_kohler_water_utility",
            "Kohler Water Utility Access",
            ["shore_fishing", "wade_access"],
            "DNR-documented wadable access at the Village of Kohler water utility.",
            "Wisconsin DNR fall shore-fishing guide",
            WI_FALL_FISHING_GUIDE,
            "On page 1 of the linked guide, find item 30, “Sheboygan River at Kohler.”",
            "Use only the signed public access. The surrounding Kohler shoreline is not universally public, and the corridor ends below Waelderhaus Dam.",
          ),
        ],
      },
    ],
  },
  root: {
    riverId: "root",
    riverName: "Root River",
    orientationNote:
      "Sections match the Lake Michigan-to-Steelhead-Facility River Run corridor. Colonial Park, Quarry Lake Park and Horlick Dam are upstream of this product endpoint and are intentionally excluded.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "root_harbor_downtown",
        foundationReachIds: ["root_harbor_downtown"],
        position: "lower",
        rangeLabel: "Lake Michigan to 6th Street",
        spots: [
          sourceMappedSpot(
            "root_sixth_street",
            "Root River at 6th Street",
            ["shore_fishing", "walk_in"],
            "DNR-documented shore-fishing access upstream and downstream of 6th Street.",
            "Wisconsin DNR Root River Access Sites",
            WI_ROOT_ACCESS_MAP,
            "On the linked one-page access map, find “6th St.” at the downstream end of the mapped river corridor.",
          ),
        ],
      },
      {
        id: "root_city_parks",
        foundationReachIds: ["root_city_parks"],
        position: "middle",
        rangeLabel: "6th Street to Island Park",
        spots: [
          sourceMappedSpot(
            "root_washington",
            "Washington Park",
            ["shore_fishing", "wade_access"],
            "DNR-documented public park with shore fishing and some wadable sections.",
            "Wisconsin DNR Root River Access Sites",
            WI_ROOT_ACCESS_MAP,
            "On the linked one-page access map, find “Washington Park.”",
          ),
          sourceMappedSpot(
            "root_island",
            "Island Park",
            ["shore_fishing", "walk_in"],
            "DNR-documented public park with primarily shore-fishing access.",
            "Wisconsin DNR Root River Access Sites",
            WI_ROOT_ACCESS_MAP,
            "On the linked one-page access map, find “Island Park.”",
          ),
        ],
      },
      {
        id: "root_lincoln_park",
        foundationReachIds: ["root_lincoln_park"],
        position: "upper",
        rangeLabel: "Island Park to Steelhead Facility",
        spots: [
          sourceMappedSpot(
            "root_lincoln",
            "Lincoln Park",
            ["shore_fishing", "wade_access"],
            "DNR-documented public park with extensive wadable access below the Steelhead Facility.",
            "Wisconsin DNR Root River Access Sites",
            WI_ROOT_ACCESS_MAP,
            "On the linked one-page access map, find “Lincoln Park” and the adjacent “Root River Steelhead Facility.”",
            "Facility operations can block, process or pass fish. Obey posted operational and refuge boundaries and do not continue above the River Run endpoint.",
          ),
        ],
      },
    ],
  },
  trail_creek: {
    riverId: "trail_creek",
    riverName: "Trail Creek",
    orientationNote:
      "Sections organize all ten Indiana DNR-named Trail Creek public fishing sites. Most tributary frontage is private; use only signed public access and obey the Springland barrier closure.",
    safetyLink: {
      label: "CHECK CURRENT INDIANA RULES →",
      url: IN_TRAIL_CREEK_ACCESS,
    },
    sections: [
      {
        id: "trail_creek_lower_city",
        foundationReachIds: ["trail_creek_lower_city"],
        position: "lower",
        rangeLabel: "Trail Creek mouth to U.S. 12",
        spots: [
          sourceMappedSpot(
            "trail_creek_dnr_building",
            "Site next to DNR building",
            ["shore_fishing", "fishing_platform"],
            "DNR-named public fishing site; the agency identifies it as accessible.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Site next to DNR building.”",
          ),
          sourceMappedSpot(
            "trail_creek_hansen_park",
            "Hansen Park (E Street)",
            ["shore_fishing", "walk_in"],
            "DNR-named lower-city public fishing site.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Hansen Park (E Street).”",
          ),
          sourceMappedSpot(
            "trail_creek_winding_creek_cove",
            "Winding Creek Cove (8th/Dickson Streets)",
            ["shore_fishing", "walk_in"],
            "DNR-named lower-city public fishing site.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Winding Creek Cove (8th/Dickson Streets).”",
          ),
          sourceMappedSpot(
            "trail_creek_fire_station_2",
            "Fire Station #2 (2005 E. U.S. Hwy 12)",
            ["shore_fishing", "walk_in"],
            "DNR-named public fishing site at the upper end of the lower-city section.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Fire Station #2 (2005 E. U.S. Hwy 12).”",
          ),
        ],
      },
      {
        id: "trail_creek_barrier_corridor",
        foundationReachIds: ["trail_creek_barrier_corridor"],
        position: "middle",
        rangeLabel: "U.S. 12 to Trail Creek Forks",
        spots: [
          sourceMappedSpot(
            "trail_creek_robert_peo",
            "Robert Peo Public Access (Liberty Trail)",
            ["shore_fishing", "walk_in"],
            "DNR-named public fishing site in the middle corridor.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Robert Peo Public Access (Liberty Trail).”",
          ),
          sourceMappedSpot(
            "trail_creek_karwick",
            "Karwick Nature Park (Karwick Road)",
            ["shore_fishing", "walk_in"],
            "DNR-named park access in the middle corridor.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Karwick Nature Park (Karwick Road).”",
          ),
          sourceMappedSpot(
            "trail_creek_us35",
            "U.S. 35 (Chapala Parkway)",
            ["shore_fishing", "walk_in"],
            "DNR-named public fishing site in the Springland/barrier corridor.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “U.S. 35 (Chapala Parkway).”",
            "Fishing is prohibited in the current signed/statutory barrier reach; verify the legal boundary before leaving the access point.",
          ),
          sourceMappedSpot(
            "trail_creek_forks",
            "Trail Creek Forks (U.S. 20)",
            ["shore_fishing", "walk_in"],
            "DNR-named public fishing site at the transition to the upper access corridor.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Trail Creek Forks (U.S. 20).”",
          ),
        ],
      },
      {
        id: "trail_creek_upper_access",
        foundationReachIds: ["trail_creek_upper_access"],
        position: "upper",
        rangeLabel: "Trail Creek Forks to Creek Ridge Park",
        spots: [
          sourceMappedSpot(
            "trail_creek_johnson_road",
            "Johnson Road (Johnson/Wozniak Roads)",
            ["shore_fishing", "walk_in"],
            "DNR-named upper-corridor public fishing site.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Johnson Road (Johnson/Wozniak Roads).”",
          ),
          sourceMappedSpot(
            "trail_creek_creek_ridge",
            "Creek Ridge Park (7943 W. 400 North)",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "DNR-named upper-corridor public fishing site; the agency identifies it as accessible.",
            "Indiana DNR Trail Creek public fishing sites",
            IN_TRAIL_CREEK_ACCESS,
            "On the linked page, open Public Access Sites and find “Creek Ridge Park (7943 W. 400 North).”",
          ),
        ],
      },
    ],
  },
  kewaunee_river: {
    riverId: "kewaunee_river",
    riverName: "Kewaunee River",
    orientationNote:
      "Sections organize every named marker on the Wisconsin DNR Kewaunee River Access Sites map plus current city- and county-documented harbor, launch, and Bruemmer Park access. Markers do not make intervening private frontage public; obey posted facility and refuge boundaries.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "kewaunee_lower_river",
        foundationReachIds: ["kewaunee_lower_river"],
        position: "lower",
        rangeLabel: "Kewaunee harbor to first Highway C bridge crossing",
        spots: [
          sourceMappedSpot(
            "kewaunee_harbor_park",
            "Harbor Park",
            ["shore_fishing", "walk_in"],
            "City-owned public park documented for fishing, with a boardwalk along Kewaunee Harbor and the lower Kewaunee River.",
            "City of Kewaunee Comprehensive Outdoor Recreation Plan 2025–2029",
            KEWAUNEE_CITY_RECREATION_PLAN,
            "In the linked City Council packet, find “Harbor Park / Tug Ludington” in the city-owned facilities section and its fishing and harbor-boardwalk description.",
            "Harbor conditions and posted city rules apply; the boardwalk is not evidence that every adjacent seawall is open to fishing.",
            "2026-09-01",
          ),
          sourceMappedSpot(
            "kewaunee_harbor_point",
            "Harbor Point Park",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "City-owned public park at 100 Hathaway Drive with a boardwalk and four documented fishing piers.",
            "City of Kewaunee Comprehensive Outdoor Recreation Plan 2025–2029",
            KEWAUNEE_CITY_RECREATION_PLAN,
            "In the linked City Council packet, find “Harbor Point Park” in the city-owned facilities section and its four fishing piers.",
            "This is harbor/river-mouth access; Lake Michigan conditions and posted city rules apply.",
            "2026-09-01",
          ),
          sourceMappedSpot(
            "kewaunee_landing",
            "Kewaunee Landing",
            ["boat_ramp", "carry_in"],
            "City-operated public launch on the north side of the Kewaunee River with daily and annual launch passes.",
            "City of Kewaunee Marina",
            KEWAUNEE_CITY_MARINA,
            "On the linked city page, find the Daily Launch Pass and Annual Launch Pass information for the city boat launch.",
            "A launch pass may be required. This is boating access, not blanket shore-fishing permission around marina slips or campground frontage.",
            "2026-09-01",
          ),
          sourceMappedSpot(
            "kewaunee_first_highway_c",
            "1st Highway C Bridge crossing",
            ["shore_fishing", "walk_in"],
            "First downstream Highway C crossing named on the DNR access map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “1st Highway C Bridge crossing.”",
            "The DNR map is not an authoritative property-boundary survey; use only signed public access or lawful right-of-way and do not cross private frontage.",
          ),
        ],
      },
      {
        id: "kewaunee_besadny_reach",
        foundationReachIds: ["kewaunee_besadny_reach"],
        position: "middle",
        rangeLabel: "First Highway C crossing to C.D. Besadny facility",
        spots: [
          sourceMappedSpot(
            "kewaunee_highway_c_launch",
            "Highway C Boat Launch",
            ["boat_ramp", "shore_fishing"],
            "Public boat launch named on the DNR access map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “Highway C Boat Launch.”",
          ),
          sourceMappedSpot(
            "kewaunee_bruemmer_river_trail",
            "Bruemmer Park River Trail",
            ["shore_fishing", "walk_in"],
            "County-documented river trail used for public fishing access on the south side of the County F bridge.",
            "Kewaunee County Tourism — Bruemmer Park Trail",
            KEWAUNEE_BRUEMMER_TRAIL,
            "On the linked county page, open “River Trail” and find the south-side fishing-access description.",
            "Fishing is prohibited in the fish-refuge trail area north of the County F bridge; remain on the documented south-side access and obey posted boundaries.",
            "2026-09-01",
          ),
          sourceMappedSpot(
            "kewaunee_besadny_facility",
            "C.D. Besadny Anadromous Fish Facility",
            ["shore_fishing", "walk_in"],
            "DNR-mapped facility and wildlife-area access at the upstream end of the salmon corridor.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “C.D. Besadny Anadromous Fish Facility.”",
            "Facility operations and posted weir/refuge restrictions control fishing; do not cross a posted boundary or infer passage.",
          ),
        ],
      },
      {
        id: "kewaunee_upper_access",
        foundationReachIds: ["kewaunee_upper_access"],
        position: "upper",
        rangeLabel: "Besadny facility to third Highway C bridge crossing",
        eligibleSpecies: ["lake_run_brown_trout", "steelhead"],
        spots: [
          sourceMappedSpot(
            "kewaunee_second_highway_c",
            "2nd Highway C Bridge crossing",
            ["shore_fishing", "walk_in"],
            "Second Highway C crossing named on the DNR access map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “2nd Highway C Bridge crossing.”",
            "The DNR map is not an authoritative property-boundary survey; use only signed public access or lawful right-of-way and do not cross private frontage.",
          ),
          sourceMappedSpot(
            "kewaunee_highway_e_launch",
            "Highway E Boat Launch",
            ["boat_ramp", "shore_fishing"],
            "Public boat launch named on the DNR access map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “Highway E Boat Launch.”",
          ),
          sourceMappedSpot(
            "kewaunee_clyde_hill",
            "Clyde Hill Bridge",
            ["shore_fishing", "walk_in"],
            "Bridge access marker named on the DNR map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “Clyde Hill Bridge.”",
            "The DNR map is not an authoritative property-boundary survey; use only signed public access or lawful right-of-way and do not cross private frontage.",
          ),
          sourceMappedSpot(
            "kewaunee_third_highway_c",
            "3rd Highway C Bridge crossing",
            ["shore_fishing", "walk_in"],
            "Upstream endpoint marker named on the DNR access map.",
            "Wisconsin DNR Kewaunee River Access Sites",
            WI_KEWAUNEE_ACCESS_MAP,
            "On the linked one-page map, find “3rd Highway C Bridge crossing.”",
            "The DNR map is not an authoritative property-boundary survey; use only signed public access or lawful right-of-way and do not cross private frontage.",
          ),
        ],
      },
    ],
  },
  umpqua_mainstem: {
    riverId: "umpqua_mainstem",
    riverName: "Umpqua River (Mainstem)",
    supportedStates: ["OR"],
    orientationNote:
      "Sections cover only the Pacific mouth-to-River Forks mainstem. North and South Umpqua are separate rivers. This inventory reconciles ODFW fishing-access names with current county, BLM, and Marine Board records; tributary-mouth closures, the permanent cyanobacteria advisory, tides, and posted site restrictions remain controlling.",
    safetyLink: {
      label: "CHECK CURRENT OREGON RULES →",
      url: "https://myodfw.com/articles/regulation-updates",
    },
    sections: [
      {
        id: "umpqua_mainstem_estuary_lower_access",
        foundationReachIds: ["umpqua_mainstem_estuary_lower"],
        position: "lower",
        rangeLabel: "Winchester Bay jetties to Scottsburg/head of tide",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          sourceMappedSpot(
            "umpqua_mainstem_salmon_harbor_marina",
            "Salmon Harbor Marina",
            ["boat_ramp"],
            "Douglas County marina with two public launch ramps and source-listed Umpqua River fishing at Winchester Bay.",
            "Douglas County — Salmon Harbor Marina",
            "https://www.douglascountyor.gov/448/Salmon-Harbor-Marina",
            "Find “Complete Marina Facilities” for the two launch ramps and “Fishing” for the listed river fishery.",
            "A marina opening is not a bar-safety, fish-presence, bank-access, or launch-condition guarantee. Check tides, the coastal bar forecast, harbor rules, and posted notices.",
            "2026-10-01",
          ),
          sourceMappedSpot(
            "umpqua_mainstem_windy_cove_fishing_dock",
            "Windy Cove Crab and Fishing Dock",
            ["fishing_platform", "shore_fishing"],
            "Douglas County public crab and fishing dock at Winchester Bay, reopened after repairs in February 2025.",
            "Douglas County Parks",
            DOUGLAS_PARK_NEWS,
            "On the linked county news page, find “Windy Cove Crab and Fishing Dock” and its reopening notice.",
            "Dock access does not establish safe jetty, shoreline, or neighboring-marina access. Confirm current dock status, harbor rules, tides, and salmon regulations.",
            "2026-10-01",
          ),
          sourceMappedSpot(
            "umpqua_mainstem_bumble_bee_launch",
            "Bumble Bee Boat Launch",
            ["boat_ramp"],
            "Public Umpqua River boat launch listed open in the current Oregon Marine Board report.",
            "Oregon State Marine Board — Opportunities and Access Report",
            OREGON_MARINE_ACCESS_REPORT,
            "Under Umpqua River, find “Bumble Bee and Rainbow Plaza boat launches are open.”",
            "The report verifies boating access, not public bank fishing, bar safety, usable depth at every tide, or fish presence.",
            "2026-10-01",
          ),
          sourceMappedSpot(
            "umpqua_mainstem_rainbow_plaza_launch",
            "Rainbow Plaza Boat Launch",
            ["boat_ramp"],
            "Public Umpqua River boat launch listed open in the current Oregon Marine Board report.",
            "Oregon State Marine Board — Opportunities and Access Report",
            OREGON_MARINE_ACCESS_REPORT,
            "Under Umpqua River, find “Bumble Bee and Rainbow Plaza boat launches are open.”",
            "The report verifies boating access, not public bank fishing, bar safety, usable depth at every tide, or fish presence.",
            "2026-10-01",
          ),
          sourcedCoordinateSpot(
            "umpqua_mainstem_scottsburg_county_park",
            "Scottsburg County Park",
            43.6496619,
            -123.8390207,
            ["boat_ramp", "shore_fishing"],
            "Douglas County-listed fishing and river access with a boat ramp near the head-of-tide boundary.",
            "Douglas County Parks",
            "https://www.douglascountyor.gov/Facilities/Facility/Details/Scottsburg-County-Park-44",
            "Bank extent, wading, tides, launch condition, parking, and adjoining frontage are not guaranteed. Check current park status and salmon rules before travel.",
            "2026-09-28",
          ),
        ],
      },
      {
        id: "umpqua_mainstem_middle_elkton_access",
        foundationReachIds: ["umpqua_mainstem_middle_elkton"],
        position: "middle",
        rangeLabel: "Scottsburg/head of tide to Elkton gauge reach",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          sourcedCoordinateSpot(
            "umpqua_mainstem_scott_creek_county_park",
            "Scott Creek County Park",
            43.6735992,
            -123.6878898,
            ["boat_ramp", "shore_fishing"],
            "Douglas County-listed fishing and river access with a boat ramp in the middle mainstem corridor.",
            "Douglas County Parks",
            "https://www.douglascountyor.gov/Facilities/Facility/Details/Scott-Creek-County-Park-43",
            "The listing does not guarantee safe wading, a usable launch at every flow, public frontage beyond the park, or conditions matching the Elkton gauge.",
            "2026-09-28",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_elkton_tyson_park",
            "Elkton Boat Ramp at Alfred S. Tyson Park",
            "Alfred S. Tyson Park, Elkton, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed public boat ramp and bank-fishing access beside the Elkton RV park.",
            "Treat Elkton as the section boundary. The access does not make adjoining frontage public or transfer Elkton gauge conditions downstream.",
          ),
        ],
      },
      {
        id: "umpqua_mainstem_upper_forks_access",
        foundationReachIds: ["umpqua_mainstem_upper_forks"],
        position: "upper",
        rangeLabel: "Elkton gauge reach to River Forks",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          odfwRoseburgSpot(
            "umpqua_mainstem_hutchinson_state_park",
            "Hutchinson State Park",
            "Hutchinson State Park, Tyee, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed bank-fishing and day-use access on the upper mainstem.",
            "Use only the signed day-use access; the listing does not establish public rights across neighboring frontage.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_osprey_boat_ramp",
            "Osprey Boat Ramp",
            "Osprey Boat Ramp, Tyee Road, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed boat ramp and bank-fishing access on the upper mainstem.",
            "Ramp, road, parking, current, and bank conditions can change; follow posted limits and do not infer access beyond the developed site.",
          ),
          sourcedCoordinateSpot(
            "umpqua_mainstem_tyee_campground",
            "Tyee Campground — Umpqua River",
            43.485025,
            -123.4842667,
            ["shore_fishing", "walk_in"],
            "BLM campground with stairs providing river access in the upper mainstem corridor.",
            "Bureau of Land Management",
            "https://www.blm.gov/visit/tyee-campground-umpqua-river",
            "Stairs to the river do not establish safe wading, year-round campground operation, legal access outside the site, or suitable conditions at every flow.",
            "2026-09-28",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_yellow_creek",
            "Yellow Creek Boat Ramp",
            "Yellow Creek Recreation Area, Oregon Highway 138",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed boat ramp and bank access with a large parking area.",
            "From June 1 through September 30, the tributary-mouth closure applies around Yellow Creek. Verify the exact 200-foot boundary and every posted site condition.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_mack_brown",
            "Mack Brown Park",
            "Mack Brown County Park, Tyee Road, Umpqua, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed wooded rural park with bank fishing on the mainstem Umpqua.",
            "Douglas County's general day-use table labels the waterbody inconsistently; ODFW's directions and fishery listing place this Tyee Road site in the mainstem inventory. Stay within signed park access.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_james_wood",
            "James Wood Boat Ramp",
            "James Wood County Park, Tyee Road, Umpqua, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed public boat ramp and bank-fishing access in a county day-use park.",
            "A developed ramp does not guarantee safe launch depth, wading, or access outside the park boundary.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_umpqua_landing",
            "Umpqua Landing County Park",
            "Umpqua Landing County Park, Fort McKay Road, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed day-use park and boat ramp at the Calapooya Creek/mainstem Umpqua confluence.",
            "This is a mainstem access, not a North Umpqua access. Observe the seasonal tributary-mouth closure and signed park boundaries.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_cleveland_rapids",
            "Cleveland Rapids Park",
            "Cleveland Rapids County Park, Garden Valley, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed boat launch and bank access for salmon, steelhead, bass, and shad.",
            "Rapids, gravel-bar shape, ramp condition, and legal shoreline access vary; stay within the signed county site.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_singleton_park",
            "Singleton Park",
            "Singleton County Park, Garden Valley, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed bank-fishing access at the North/South Umpqua confluence.",
            "Confluence currents and property boundaries are complex. Use only the signed park access and do not cross onto neighboring land.",
          ),
          odfwRoseburgSpot(
            "umpqua_mainstem_river_forks",
            "River Forks Park",
            "River Forks County Park, Roseburg, Oregon",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "ODFW-listed family park with a boat ramp and bank fishing at the North/South Umpqua confluence.",
            "The mainstem salmon corridor ends at the confluence. Confirm which channel and regulation section you are fishing before leaving the park access.",
          ),
        ],
      },
    ],
  },
  north_umpqua: {
    riverId: "north_umpqua",
    riverName: "North Umpqua River",
    supportedStates: ["OR"],
    orientationNote:
      "Sections stop at the legal marker below Soda Springs Dam. The inventory uses ODFW-named fishing access plus current county, BLM, Forest Service, and Marine Board records. Winchester, Rock Creek/Deadline, fly-only, watercraft, emergency-rule, dam, and posted property restrictions create legal gaps; a recommended section never means every bank is open or safe.",
    safetyLink: {
      label: "CHECK CURRENT OREGON RULES →",
      url: "https://myodfw.com/articles/regulation-updates",
    },
    sections: [
      {
        id: "north_umpqua_lower_winchester_access",
        foundationReachIds: ["north_umpqua_lower_winchester"],
        position: "lower",
        rangeLabel: "River Forks mouth to the Winchester closure",
        eligibleSpecies: ["coho_salmon", "steelhead"],
        spots: [
          sourcedCoordinateSpot(
            "north_umpqua_hestness_landing",
            "Hestness Landing County Park",
            43.2845602,
            -123.3914653,
            ["boat_ramp", "shore_fishing"],
            "Douglas County-listed fishing and river access with a boat ramp in the lower North Umpqua.",
            "Douglas County Parks",
            "https://www.douglascountyor.gov/Facilities/Facility/Details/Hestness-Landing-County-Park-28",
            "Stay outside every posted Winchester closure. Bank extent, wading, current, ramp condition, parking, and legal fishing boundaries must be confirmed on site.",
            "2026-09-28",
          ),
          odfwRoseburgSpot(
            "north_umpqua_amacher",
            "Amacher County Park",
            "John P. Amacher County Park, Winchester, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed North Umpqua boat ramp with some bank access near Winchester.",
            "The Old Highway 99 bridge-to-200-feet-above-Winchester-Dam reach is closed. Confirm the bridge, dam, and posted closure boundaries before fishing; the access listing does not override them.",
          ),
        ],
      },
      {
        id: "north_umpqua_middle_rock_creek_access",
        foundationReachIds: ["north_umpqua_middle_rock_creek"],
        position: "middle",
        rangeLabel: "Above Winchester to the Rock Creek/Deadline legal gap",
        eligibleSpecies: ["coho_salmon", "steelhead"],
        spots: [
          odfwRoseburgSpot(
            "north_umpqua_whistlers_bend",
            "Whistler’s Bend Park",
            "Whistler's Bend County Park, Glide, Oregon",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "ODFW-listed boat ramp, campground, and hiking-trail access on the North Umpqua.",
            "Use signed park access only; ramp conditions, river current, and open fishing rules must be checked before travel.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_colliding_rivers",
            "Colliding Rivers Boat Ramp",
            "Colliding Rivers County Park, Glide, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed salmon and steelhead access at the North Umpqua/Little River confluence.",
            "Little River has separate rules. Confirm the receiving water, tributary boundary, ramp condition, and current North Umpqua restrictions.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_narrows",
            "The Narrows Wayside",
            "The Narrows Wayside County Park, Idleyld Park, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed popular bank-fishing access on the North Umpqua.",
            "An overlook or bank-access listing does not establish safe wading or access beyond the signed wayside.",
          ),
          sourcedCoordinateSpot(
            "north_umpqua_swiftwater_day_use",
            "Swiftwater Day Use Area",
            43.33314,
            -123.00476,
            ["shore_fishing", "fishing_platform", "walk_in"],
            "BLM day-use site with bank fishing and an accessible fishing platform in the middle corridor.",
            "Bureau of Land Management",
            "https://www.blm.gov/visit/swiftwater-day-use-area",
            "Fly-only water begins a few hundred yards upriver. Do not enter the closed painted-lines-to-Deadline segment; verify current signs, site status, and legal species rules.",
            "2026-09-28",
          ),
          sourceMappedSpot(
            "north_umpqua_lone_rock",
            "Lone Rock Slide Put-In",
            ["carry_in"],
            "Named North Umpqua put-in and legal-section landmark listed open in the current Oregon Marine Board report.",
            "Oregon State Marine Board — Opportunities and Access Report",
            OREGON_MARINE_ACCESS_REPORT,
            "Under North Umpqua River, find “Lone Rock” in the list of open boating access sites.",
            "This is a regulation boundary as well as a launch. The report verifies boating access, not bank fishing, launch suitability at every flow, or permission outside the site.",
            "2026-10-01",
          ),
        ],
      },
      {
        id: "north_umpqua_upper_wsr_access",
        foundationReachIds: ["north_umpqua_upper_wsr"],
        position: "upper",
        rangeLabel: "Fly Area to the marker below Soda Springs Dam",
        eligibleSpecies: ["coho_salmon"],
        spots: [
          odfwRoseburgSpot(
            "north_umpqua_cable_crossing",
            "Cable Crossing Wayside",
            "Cable Crossing Wayside, Oregon Highway 138, Idleyld Park",
            ["shore_fishing", "walk_in"],
            "ODFW-listed fly-fishing hole with bank access in the Wild and Scenic corridor.",
            "The driveway is steep and short. Fly-only rules, no-angling-from-watercraft rules, and current emergency restrictions remain controlling.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_baker_wayside",
            "Baker Wayside",
            "Richard G. Baker Park, Oregon Highway 138, Idleyld Park",
            ["shore_fishing", "walk_in"],
            "ODFW-listed day-use area with bank fishing in Richard G. Baker Park.",
            "Fly-only and no-angling-from-watercraft rules apply; verify the signed site entrance and current road or wildfire status.",
          ),
          sourceMappedSpot(
            "north_umpqua_susan_creek_day_use",
            "Susan Creek Day-Use Area",
            ["shore_fishing", "carry_in", "walk_in"],
            "BLM day-use area with source-listed fly-fishing and river access for raft launching.",
            "Bureau of Land Management — North Umpqua Wild and Scenic River",
            "https://www.blm.gov/programs/national-conservation-lands/oregon-washington/north-umpqua-wsr",
            "Find “Susan Creek Day-Use” under Day Use Areas and the Fishing section's access guidance.",
            "Fly-only and no-angling-from-watercraft rules apply. Launch access does not establish safe bank or wading conditions.",
            "2026-10-01",
          ),
          sourcedCoordinateSpot(
            "north_umpqua_susan_creek",
            "Susan Creek Campground",
            43.2966667,
            -122.8933333,
            ["shore_fishing", "walk_in"],
            "BLM campground with source-listed fishing access in the upper Wild and Scenic corridor.",
            "Bureau of Land Management",
            "https://www.blm.gov/visit/susan-creek-campground",
            "Fly-fishing-only and no-angling-from-watercraft rules apply in this corridor. Verify campground status, posted boundaries, road conditions, and river safety before travel.",
            "2026-09-28",
          ),
          odfwRoseburgSpot(
            "north_umpqua_bogus_creek",
            "Bogus Creek Campground",
            "Bogus Creek Campground, Oregon Highway 138",
            ["shore_fishing", "walk_in"],
            "ODFW-listed primarily catch-and-release bank access in the fly-only corridor.",
            "The separate Bogus Creek raft launch is currently reported closed after the Archie Creek fire. Do not treat campground fishing access as an open launch; verify campground, road, and fire status.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_mott_bridge",
            "Camp Water at Mott Bridge",
            "Mott Bridge, Steamboat, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed historic fly-fishing access reached by a trail from Mott Bridge.",
            "Park only where allowed and remain on the public trail. Fly-only and no-angling-from-watercraft rules apply.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_apple_creek",
            "Apple Creek Campground",
            "Apple Creek Campground, Oregon Highway 138, Idleyld Park",
            ["shore_fishing", "walk_in"],
            "ODFW-listed bank fishing with North Umpqua Trail access in the fly-only corridor.",
            "The Forest Service can close this seasonal campground. Confirm current site status; no listing guarantees road, parking, or trail availability.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_horseshoe_bend",
            "Horseshoe Bend Campground",
            "Horseshoe Bend Campground, Dry Creek area, Oregon",
            ["boat_ramp", "shore_fishing"],
            "ODFW-listed raft launch and bank-fishing access in the fly-only corridor.",
            "Fishing from watercraft is prohibited in this corridor. Verify seasonal campground, launch, wildfire, and road status before travel.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_eagle_rock",
            "Eagle Rock Campground",
            "Eagle Rock Campground, North Umpqua River, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed bank-fishing and campground access in the fly-only corridor.",
            "Confirm seasonal campground and road status. Fly-only and no-angling-from-watercraft rules apply.",
          ),
          odfwRoseburgSpot(
            "north_umpqua_boulder_flat",
            "Boulder Flat Campground",
            "Boulder Flat Campground, Toketee, Oregon",
            ["shore_fishing", "walk_in"],
            "ODFW-listed fishing access beside the North Umpqua near Boulder Creek Wilderness.",
            "The Marine Board reported sweepers near the Boulder Flat put-in in September 2026. Confirm current hazards, campground status, fly-only rules, and the downstream Soda Springs legal endpoint.",
          ),
        ],
      },
    ],
  },
  clackamas: {
    riverId: "clackamas",
    riverName: "Clackamas River",
    orientationNote:
      "Only government-documented parks in the modeled corridor are shown. Park access does not make adjoining frontage public, and PGE facility boundaries remain controlling.",
    safetyLink: {
      label: "CHECK CURRENT OREGON RULES →",
      url: "https://myodfw.com/fishing/regulation-updates",
    },
    sections: [
      {
        id: "clackamas_lower_river",
        foundationReachIds: ["clackamas_lower_river"],
        position: "lower",
        rangeLabel: "Willamette confluence to Carver",
        spots: [
          sourceMappedSpot(
            "clackamas_clackamette",
            "Clackamette Park",
            ["shore_fishing", "boat_ramp"],
            "ODFW-documented confluence access with extensive bank angling and a boat ramp.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Clackamette Park” in the linked ODFW guide.",
            "Confluence and boating conditions can differ sharply from the Oregon City gauge.",
            "2026-09-02",
          ),
          sourceMappedSpot(
            "clackamas_cross_memorial",
            "Cross Memorial Park",
            ["shore_fishing", "walk_in"],
            "ODFW-documented bank-fishing access in the lower corridor.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Cross Memorial Park” in the linked ODFW guide.",
            undefined,
            "2026-09-02",
          ),
          sourceMappedSpot(
            "clackamas_riverside",
            "Riverside Park",
            ["shore_fishing", "boat_ramp"],
            "ODFW-documented Clackamas River bank-fishing access with a public boat ramp, restrooms and picnic facilities.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Riverside Park, Clackamas” in the linked ODFW guide.",
            "The guide lists a Memorial Day through October 31 trout season for this location; verify current species regulations, county park status and launch conditions before use.",
            "2026-09-08",
          ),
          sourceMappedSpot(
            "clackamas_carver",
            "Carver Park",
            ["shore_fishing", "boat_ramp"],
            "ODFW-documented bank and boat-ramp access at the lower/middle boundary.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Carver Park” in the linked ODFW guide.",
            "County parking or launch fees may apply.",
            "2026-09-02",
          ),
        ],
      },
      {
        id: "clackamas_middle_river",
        foundationReachIds: ["clackamas_middle_river"],
        position: "middle",
        rangeLabel: "Carver to River Mill Dam",
        spots: [
          sourceMappedSpot(
            "clackamas_barton",
            "Barton Park",
            ["shore_fishing", "boat_ramp"],
            "ODFW-documented bank and boat-ramp access in the middle corridor.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Barton Park” in the linked ODFW guide.",
            "County parking or launch fees may apply.",
            "2026-09-02",
          ),
          sourceMappedSpot(
            "clackamas_bonnie_lure",
            "Bonnie Lure Park",
            ["shore_fishing", "walk_in"],
            "ODFW-named bank-angling access on the Clackamas River below River Mill.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Bonnie Lure Park” in the Cross Memorial Park entry of the linked ODFW guide.",
            "Use only signed park access; adjoining frontage is not universally public.",
            "2026-09-02",
          ),
          sourceMappedSpot(
            "clackamas_milo_mciver",
            "Milo McIver State Park",
            ["shore_fishing", "boat_ramp", "walk_in"],
            "ODFW-documented bank and boat-ramp access near the upper end of the supported corridor.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Milo McIver State Park” in the linked ODFW guide.",
            "State-park fees and posted PGE boundaries apply; verify the exact legal reach before fishing.",
            "2026-09-02",
          ),
        ],
      },
      {
        id: "clackamas_coho_corridor",
        foundationReachIds: ["clackamas_coho_corridor"],
        position: "upper",
        rangeLabel: "River Mill to North Fork",
        eligibleSpecies: ["coho_salmon"],
        spots: [
          sourceMappedSpot(
            "clackamas_estacada_lake",
            "Estacada Lake",
            ["shore_fishing", "fishing_platform", "boat_ramp"],
            "ODFW-documented city-park bank, dock, platform, and boat-ramp access on the reservoir behind River Mill Dam.",
            "Oregon DFW 50 places to fish within 60 minutes",
            OR_CLACKAMAS_ACCESS,
            "Find “Estacada Lake” in the linked ODFW guide.",
            "This spot is eligible only for the modeled early coho corridor. Fall Chinook River Run ends below River Mill Dam; posted PGE boundaries and reservoir boating conditions apply.",
            "2026-09-02",
          ),
        ],
      },
    ],
  },
  manitowoc: {
    riverId: "manitowoc",
    riverName: "Manitowoc River",
    orientationNote:
      "Only individually verified city or county mainstem access is shown. Branch River markers and map-only sites that did not pass a second-source audit are excluded.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "manitowoc_lower_river",
        foundationReachIds: ["manitowoc_lower_river"],
        position: "lower",
        rangeLabel: "Lake Michigan mouth to Michigan Avenue",
        spots: [
          sourceMappedSpot(
            "manitowoc_schuette",
            "Henry Schuette Park",
            ["shore_fishing", "carry_in", "walk_in"],
            "City-documented fishing areas, accessible canoe/kayak launch, parking, and river trails at 3700 Broadway.",
            "City of Manitowoc facilities",
            MANITOWOC_CITY_PARKS,
            "Open Henry Schuette Park and confirm the fishing-area and canoe/kayak-launch amenities.",
            "The canoe/kayak launch may be removed seasonally; confirm installation and park conditions before relying on it.",
            "2026-09-08",
          ),
          sourceMappedSpot(
            "manitowoc_manitou",
            "Manitou Park & Conservancy",
            ["fishing_platform", "boat_ramp", "carry_in", "walk_in"],
            "City-documented accessible fishing and boat/kayak launch at 2901 Michigan Avenue.",
            "City of Manitowoc facilities",
            MANITOWOC_CITY_PARKS,
            "Open Manitou Park & Conservancy and confirm accessible fishing and launch amenities.",
            undefined,
            "2026-09-02",
          ),
        ],
      },
      {
        id: "manitowoc_middle_river",
        foundationReachIds: ["manitowoc_middle_river"],
        position: "middle",
        rangeLabel: "Michigan Avenue to Manitowoc Rapids",
        spots: [
          sourceMappedSpot(
            "manitowoc_rapids_access",
            "Manitowoc River Access",
            ["shore_fishing", "walk_in"],
            "County-owned 2.5-acre public bank-fishing access west of the County R bridge.",
            "Manitowoc County Parks",
            MANITOWOC_COUNTY_ACCESS,
            "Confirm the public bank-fishing description on the linked county page.",
            undefined,
            "2026-09-02",
          ),
        ],
      },
      {
        id: "manitowoc_upper_corridor",
        foundationReachIds: ["manitowoc_upper_corridor"],
        position: "upper",
        rangeLabel: "Manitowoc Rapids to Clarks Mills",
        spots: [
          sourceMappedSpot(
            "manitowoc_lower_cato_falls",
            "Lower Cato Falls County Park",
            ["shore_fishing", "walk_in"],
            "County-owned park with 2,040 feet of Manitowoc River frontage and stairway access to the river corridor.",
            "Manitowoc County Parks",
            MANITOWOC_LOWER_CATO,
            "Confirm the river-frontage, stairway-access, and park-season details on the linked county page.",
            "Open only April 1 through October 31, dawn to dusk. Do not use this recommendation after the seasonal closure; steep banks, gorge terrain, and posted boundaries apply.",
            "2026-09-02",
          ),
        ],
      },
    ],
  },
  oswego: {
    riverId: "oswego",
    riverName: "Oswego River",
    orientationNote:
      "The product covers only the Lake Ontario mouth-to-Varick Dam corridor. Hydropower barriers, mandatory-PFD areas, and posted closures override every recommendation.",
    safetyLink: {
      label: "CHECK CURRENT NEW YORK RULES →",
      url:
        "https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries",
    },
    sections: [
      {
        id: "oswego_lower_harbor",
        foundationReachIds: ["oswego_lower_harbor"],
        position: "lower",
        rangeLabel: "Lake Ontario mouth to Utica Street",
        spots: [
          sourceMappedSpot(
            "oswego_wrights_landing",
            "Wright's Landing",
            ["boat_ramp"],
            "DEC-documented municipal hard-surface public launch at the Lake Ontario/Oswego River mouth.",
            "New York DEC Oswego River and boat-launch pages",
            NY_OSWEGO_LAUNCHES,
            "Find Wright's Landing in the Oswego County launch list.",
            "Launch fees and Lake Ontario conditions apply; a launch is not blanket marina shore-fishing access.",
            "2026-09-02",
          ),
        ],
      },
      {
        id: "oswego_terminal_tailwater",
        foundationReachIds: ["oswego_terminal_tailwater"],
        position: "upper",
        rangeLabel: "Utica Street to Varick Dam",
        spots: [
          sourceMappedSpot(
            "oswego_linear_park",
            "Linear Park",
            ["shore_fishing", "fishing_platform", "walk_in"],
            "DEC-documented west-side shore-fishing access with wheelchair access below the dam.",
            "New York DEC Oswego River",
            NY_OSWEGO_RIVER,
            "Find Linear Park under Public Access on the linked DEC page.",
            "Mandatory PFD and posted hydropower boundaries apply; Leto Island does not provide dam access.",
            "2026-09-02",
          ),
          namedSpot(
            "oswego_river_walk_east",
            "Oswego River Walk East",
            "East bank of the Oswego River, Oswego, NY",
            ["shore_fishing", "walk_in"],
            "City-maintained east-bank river walk expressly identified for public fishing and pedestrian access.",
            "City of Oswego waterfront facilities",
            "https://www.oswegony.gov/departments/marina_waterfront.php",
            "Mandatory PFD requirements, posted hydropower boundaries and temporary closures apply. The walkway does not authorize entry onto Leto Island or adjacent private property.",
            "2026-09-08",
          ),
          sourceMappedSpot(
            "oswego_lock_8_launch",
            "Oswego River Municipal Launch near Lock O8",
            ["boat_ramp"],
            "Municipal hard-surface public launch listed in DEC's county launch inventory within the supported Oswego corridor.",
            "New York DEC Oswego County boat launches",
            NY_OSWEGO_LAUNCHES,
            "Find the Oswego River municipal launch at 43.457103, -76.508731.",
            "Confirm current lock, navigation, current, and parking conditions before launching.",
            "2026-09-02",
          ),
        ],
      },
    ],
  },
  bois_brule: {
    riverId: "bois_brule",
    riverName: "Bois Brule River",
    orientationNote:
      "Sections match the Lake Superior-to-Highway-2 fall corridor. State Forest angler lots are day use only; private roadside entries and the permanent or seasonal fish-refuge locations are intentionally excluded.",
    safetyLink: {
      label: "CHECK CURRENT WISCONSIN RULES →",
      url: WI_FISHING_RULES,
    },
    sections: [
      {
        id: "bois_brule_mouth_lower",
        foundationReachIds: ["bois_brule_mouth_lower"],
        position: "lower",
        rangeLabel: "Lake Superior to Fishway Refuge",
        spots: [
          sourceMappedSpot(
            "brule_mouth",
            "Mouth of the Brule",
            ["shore_fishing", "carry_in"],
            "Wisconsin DNR-documented lower-river angler access at Lake Superior.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 1, “Mouth of the Brule.”",
          ),
          sourceMappedSpot(
            "brule_weir_riffles",
            "Weir Riffles",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 2, “Weir Riffles.”",
          ),
          sourceMappedSpot(
            "brule_johnsons",
            "Johnson's Hole",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 3, “Johnson's Hole.”",
          ),
          sourceMappedSpot(
            "brule_saaris",
            "Saari's Lot",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 4, “Saari's Lot.”",
          ),
          sourceMappedSpot(
            "brule_lyons",
            "Lyon's Lot",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 5, “Lyon's Lot.”",
          ),
          sourceMappedSpot(
            "brule_old_cloverland",
            "Old Cloverland Dump",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 6, “Old Cloverland Dump.”",
          ),
          sourceMappedSpot(
            "brule_mcneils_east",
            "McNeil's East",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 7, “McNeil's East.”",
          ),
          sourceMappedSpot(
            "brule_mcneils_west",
            "McNeil's West",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 8, “McNeil's West.”",
          ),
          sourceMappedSpot(
            "brule_harveys",
            "Harvey's",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river angler lot and walk-in access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 9, “Harvey's.”",
          ),
          sourceMappedSpot(
            "brule_cloverland_park",
            "Cloverland Park",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented lower-river public angler access downstream from the fishway.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 10, “Cloverland Park.”",
            "The fishway and its signed 500-foot refuge are upstream. Obey every posted refuge boundary.",
          ),
          sourceMappedSpot(
            "brule_highway_13",
            "Highway 13 Landing",
            ["shore_fishing", "carry_in"],
            "Wisconsin DNR-documented lower-river road crossing and designated landing downstream from the fishway.",
            "Wisconsin DNR Brule River paddling guide",
            WI_BRULE_PADDLING,
            "In the linked official guide, find “Highway 13 to mouth” in the landing-to-landing travel table.",
            "The fishway and its signed 500-foot refuge are just upstream. Obey every posted refuge boundary.",
          ),
        ],
      },
      {
        id: "bois_brule_rapids",
        foundationReachIds: ["bois_brule_rapids"],
        position: "middle",
        rangeLabel: "Fishway Refuge to County Highway FF",
        spots: [
          sourceMappedSpot(
            "brule_loveland",
            "Drew's Landing / Loveland Road",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 12, “Drew's Landing/Loveland Road.”",
          ),
          sourceMappedSpot(
            "brule_clay_road",
            "Clay Road / Bachelor's",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 13, “Clay Road/Bachelor's.”",
          ),
          sourceMappedSpot(
            "brule_ff_angler_lot",
            "County Highway FF Angler Lot",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented designated angler lot near County Highway FF.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 17, “CTH FF Angler Lot.”",
            "Use the designated angler lot only; the separate FF roadside entry documented in the report is on private property and is not listed here.",
          ),
        ],
      },
      {
        id: "bois_brule_upper_lower",
        foundationReachIds: ["bois_brule_upper_lower"],
        position: "upper",
        rangeLabel: "County Highway FF to Highway 2",
        spots: [
          sourceMappedSpot(
            "brule_pine_tree",
            "Pine Tree",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented State Forest angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 19, “Pine Tree.”",
          ),
          sourceMappedSpot(
            "brule_copper_range",
            "Copper Range / Coop Park",
            ["shore_fishing", "carry_in"],
            "Wisconsin DNR-documented campground-area angler access and canoe landing.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 20, “Copper Range/Coop Park.”",
          ),
          sourceMappedSpot(
            "brule_high_landing",
            "High Landing",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented State Forest angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 21, “High Landing.”",
          ),
          sourceMappedSpot(
            "brule_black_landing",
            "Black Landing",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented State Forest angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 22, “Black Landing.”",
          ),
          sourceMappedSpot(
            "brule_rocky_run",
            "Rocky Run",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented State Forest angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 23, “Rocky Run.”",
          ),
          sourceMappedSpot(
            "brule_bradys",
            "Brady's Hole",
            ["shore_fishing", "walk_in"],
            "Wisconsin DNR-documented State Forest angler lot and river access.",
            "Wisconsin DNR lower Bois Brule creel report",
            WI_BRULE_ACCESS_REPORT,
            "In Table 2 on report page 15, find access 24, “Brady's Hole.”",
          ),
          sourceMappedSpot(
            "brule_highway_2",
            "Highway 2 Landing",
            ["shore_fishing", "carry_in"],
            "Wisconsin DNR-documented landing at the upstream end of the supported fall corridor.",
            "Wisconsin DNR Brule River paddling guide",
            WI_BRULE_PADDLING,
            "In the linked official guide, find “Highway 2 to Pine Tree” in the landing-to-landing travel table.",
            "The fall River Run corridor ends on the downstream side of Highway 2.",
          ),
        ],
      },
    ],
  },
  salmon_ny: {
    riverId: "salmon_ny",
    riverName: "Salmon River",
    supportedStates: ["NY"],
    orientationNote:
      "Sections stop at the Lighthouse Hill tailrace and use only NYSDEC-listed fishing access. Fly-only areas, hatchery-property boundaries, night rules, and private land remain controlled by current regulations and posted signs.",
    safetyLink: {
      label: "CHECK CURRENT NYSDEC TRIBUTARY RULES →",
      url:
        "https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries",
    },
    sections: [
      {
        id: "salmon_ny_lower_audited",
        foundationReachIds: ["salmon_ny_lower"],
        position: "lower",
        rangeLabel: "Port Ontario to Pulaski",
        spots: [
          nySalmonAccess(
            "salmon_ny_pine_grove",
            "Pine Grove",
            "Pine Grove Road off Route 3, 0.5 mile south of Route 13 at Port Ontario",
            ["boat_ramp", "shore_fishing"],
            "NYSDEC-listed dual-gravel-ramp access to Lake Ontario at the Salmon River mouth.",
            "This is mouth/boat access, not proof of safe river wading; confirm lake, ramp, and posted conditions.",
          ),
          nySalmonAccess(
            "salmon_ny_port_ontario",
            "Port Ontario",
            "Route 3",
            ["fishing_platform", "walk_in", "shore_fishing"],
            "NYSDEC-listed parking with a wheelchair-accessible fishing/viewing platform and walking path.",
            "Use the marked access and confirm estuary water, parking, and posted boundaries on arrival.",
          ),
          nySalmonAccess(
            "salmon_ny_blackhole",
            "Blackhole",
            "North Jefferson and Bridge Streets, Pulaski",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed Pulaski fishing location with parking.",
            "Use designated parking and signed river access; adjacent parcels are not implied public.",
          ),
          nySalmonAccess(
            "salmon_ny_long_bridge",
            "Long Bridge Pool (Staircase)",
            "South Jefferson Street, Pulaski",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed downtown Pulaski fishing location also known as the Staircase.",
            "Stairs, current, and high water can limit access; assess conditions on site.",
          ),
          nySalmonAccess(
            "salmon_ny_short_bridge",
            "Short Bridge Pool",
            "Route 11, downtown Pulaski",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed downtown Pulaski fishing location.",
            "A named pool is not a parking or safe-entry guarantee; follow signs and avoid private land.",
          ),
          nySalmonAccess(
            "salmon_ny_ballpark",
            "Ballpark",
            "Route 11, Pulaski",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed Pulaski fishing location with parking.",
            "Use the designated lot and signed route to the river.",
          ),
          nySalmonAccess(
            "salmon_ny_haldane",
            "Haldane Community Center",
            "North Jefferson Street and Maple Avenue, Pulaski",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed Pulaski fishing access with parking.",
            "Community-center parking does not authorize access outside the signed fishing route.",
          ),
        ],
      },
      {
        id: "salmon_ny_middle_audited",
        foundationReachIds: ["salmon_ny_middle"],
        position: "middle",
        rangeLabel: "Pulaski to Pineville",
        spots: [
          nySalmonAccess(
            "salmon_ny_compactor",
            "Compactor Pool",
            "County Route 2A",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "NYSDEC-listed parking and drift-boat launch in the middle mainstem corridor.",
            "Drift-boat launch status and water suitability can change; verify posted conditions.",
          ),
          nySalmonAccess(
            "salmon_ny_sportsman_north",
            "Sportsman Pool (North)",
            "Centerville Road",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed north-side Sportsman Pool access with parking.",
            "Use only the signed access; similarly named north and south entries are distinct.",
          ),
          nySalmonAccess(
            "salmon_ny_sportsman_south",
            "Sportsman Pool (South)",
            "Route 13",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed south-side Sportsman Pool access with parking.",
            "Use only the signed access; similarly named north and south entries are distinct.",
          ),
          nySalmonAccess(
            "salmon_ny_fishing_museum",
            "Fishing Museum",
            "Route 13",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed Route 13 fishing location with parking.",
            "Use the designated lot and signed river access; do not infer access across neighboring property.",
          ),
          nySalmonAccess(
            "salmon_ny_pineville",
            "Pineville",
            "Route 48",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "NYSDEC-listed parking and drift-boat launch near the USGS Pineville station.",
            "The gauge describes this vicinity, not every downstream access; verify launch and flow conditions.",
          ),
        ],
      },
      {
        id: "salmon_ny_upper_audited",
        foundationReachIds: ["salmon_ny_upper"],
        position: "upper",
        rangeLabel: "Pineville to Lighthouse Hill tailrace",
        spots: [
          nySalmonAccess(
            "salmon_ny_trestle_north",
            "Trestle Pool (North)",
            "Sheepskin Road",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed north-side Trestle Pool access with parking.",
            "Use only signed paths; north and south access points are distinct.",
          ),
          nySalmonAccess(
            "salmon_ny_trestle_south",
            "Trestle Pool (South)",
            "Route 13",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed south-side Trestle Pool access with parking.",
            "Use only signed paths; north and south access points are distinct.",
          ),
          nySalmonAccess(
            "salmon_ny_ellis_cove",
            "Ellis Cove",
            "Route 42",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed upper-river fishing location with parking.",
            "Stay within signed Public Fishing Rights and assess steep or slippery approaches.",
          ),
          nySalmonAccess(
            "salmon_ny_altmar_north",
            "Altmar North",
            "Route 52",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed Altmar fishing location with parking.",
            "Nearby fly sections and hatchery property have separate boundaries and rules.",
          ),
          nySalmonAccess(
            "salmon_ny_lower_fly",
            "Lower Fly",
            "Route 52, Altmar",
            ["boat_ramp", "shore_fishing", "walk_in"],
            "NYSDEC-listed parking and drift-boat launch at the Lower Fly Section.",
            "The fly-fishing section has distinct seasonal dates, hours, tackle, and release rules.",
          ),
          nySalmonAccess(
            "salmon_ny_paradise_pool",
            "Paradise Pool",
            "Route 22",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed upper-river fishing location with parking.",
            "Nearby fly sections have distinct rules; the reservoir is outside River Run's corridor.",
          ),
          nySalmonAccess(
            "salmon_ny_upper_fly",
            "Upper Fly",
            "Route 22",
            ["shore_fishing", "walk_in"],
            "NYSDEC-listed parking at the Upper Fly Section below the tailrace endpoint.",
            "Confirm the Upper Fly Section's current opening dates, hours, tackle, release rules, and marked upstream boundary.",
          ),
        ],
      },
    ],
  },
  oak_orchard: {
    riverId: "oak_orchard",
    riverName: "Oak Orchard Creek",
    supportedStates: ["NY"],
    orientationNote:
      "The inventory follows NYSDEC Public Fishing Rights from Point Breeze to Waterport Dam. PFR is a fishing easement, not general permission beyond marked banks and footpaths.",
    safetyLink: {
      label: "CHECK CURRENT NYSDEC TRIBUTARY RULES →",
      url:
        "https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries",
    },
    sections: [
      {
        id: "oak_orchard_lower_audited",
        foundationReachIds: ["oak_orchard_lower"],
        position: "lower",
        rangeLabel: "Point Breeze to Route 18",
        spots: [
          namedSpot(
            "oak_orchard_county_marine_park",
            "Orleans County Marine Park",
            "14300 Ontario Street, Kent, NY 14477",
            ["boat_ramp", "shore_fishing"],
            "County-operated public launch, fishing dock, transient docking, parking, and seasonal facilities on the east side of the Oak Orchard River at Point Breeze.",
            "Orleans County Tourism — facility operator listing",
            "https://www.orleanscountytourism.com/destinations/orleans-county-marine-park-1",
            "The park is seasonal (currently listed April 15–November 1, 7 a.m.–10 p.m.); verify hours and dock/launch status before travel.",
          ),
          namedSpot(
            "oak_orchard_state_marine_park",
            "Oak Orchard State Marine Park",
            "978 Archbald Road, Waterport, NY 14571",
            ["boat_ramp", "shore_fishing"],
            "State-operated four-bay public launch with picnic area and comfort facilities on the west side of the lower Oak Orchard corridor.",
            "Orleans County Tourism — state-facility listing",
            "https://www.orleanscountytourism.com/destinations/oak-orchard-state-marine-park-1",
            "A day-use fee may apply; a launch does not establish safe river wading or access across adjacent private shoreline.",
          ),
          sourceMappedSpot(
            "oak_orchard_river_piers",
            "Oak Orchard River Piers",
            ["shore_fishing", "walk_in"],
            "NYSDEC's PFR map labels the river piers at the Lake Ontario mouth as public fishing orientation features.",
            "NYSDEC Oak Orchard River Public Fishing Rights",
            "https://dec.ny.gov/sites/default/files/pfroakorchrv.pdf",
            "On Map 1, find “River Piers” at Point Breeze where Oak Orchard River enters Lake Ontario.",
            "Pier surface, wave, ice, and closure conditions are not represented; check posted conditions before entry.",
          ),
        ],
      },
      {
        id: "oak_orchard_middle_audited",
        foundationReachIds: ["oak_orchard_middle"],
        position: "middle",
        rangeLabel: "Route 18 to Park Avenue area",
        spots: [
          sourceMappedSpot(
            "oak_orchard_pfr_footpaths",
            "Oak Orchard PFR Parking and Footpaths",
            ["shore_fishing", "walk_in", "wade_access"],
            "NYSDEC maps every signed angler-parking marker, public fishing easement, and footpath in this otherwise unnamed middle-corridor access network.",
            "NYSDEC Oak Orchard River Public Fishing Rights",
            "https://dec.ny.gov/sites/default/files/pfroakorchrv.pdf",
            "On Map 1, use the Angler Parking, Start of Footpath, Footpath, Left Bank PFR, and Right Bank PFR symbols between Route 18 and Park Avenue. Individual map markers are intentionally not given invented place names.",
            "Property beyond mapped footpaths is private and requires permission; PFR widths are generalized and not survey boundaries.",
          ),
        ],
      },
      {
        id: "oak_orchard_upper_audited",
        foundationReachIds: ["oak_orchard_upper"],
        position: "upper",
        rangeLabel: "Park Avenue area to Waterport Dam",
        spots: [
          namedSpot(
            "oak_orchard_park_avenue_fishing_trail",
            "Park Avenue Fishing Trail",
            "Park Avenue Extension, Waterport, NY 14571",
            ["shore_fishing", "walk_in", "wade_access"],
            "County-listed state access trail serving the 15.8-acre Oak Orchard River Fishing Access Area and its signed riverbank easements.",
            "Orleans County Tourism — Oak Orchard River Stream Fishing Access",
            "https://www.orleanscountytourism.com/destinations/oak-orchard-river-stream-fishing-access",
            "The area's rules prohibit direct entry from Park Avenue or Park Avenue Extension; enter through the designated state trail and NYSDEC parking route only.",
          ),
          sourceMappedSpot(
            "oak_orchard_waterport_tailrace",
            "Waterport Dam PFR",
            ["shore_fishing", "walk_in", "wade_access"],
            "NYSDEC PFR mapping carries marked fishing easements and footpaths to the Waterport Reservoir Dam endpoint.",
            "NYSDEC Oak Orchard River Public Fishing Rights",
            "https://dec.ny.gov/sites/default/files/pfroakorchrv.pdf",
            "On Map 1, follow marked PFR, angler parking, and footpaths to Waterport Reservoir Dam.",
            "High-water overflow channels can strand fish and become hazardous; obey signed dam, private-property, and seasonal boundaries.",
          ),
        ],
      },
    ],
  },
  lower_genesee: {
    riverId: "lower_genesee",
    riverName: "Lower Genesee River",
    supportedStates: ["NY"],
    orientationNote:
      "The inventory includes current official harbor fishing/launch access plus the source-listed Seth Green–Lower Falls fishing area. General river trails and overlooks are omitted unless an authoritative source expressly establishes fishing access.",
    safetyLink: {
      label: "CHECK CURRENT NYSDEC TRIBUTARY RULES →",
      url:
        "https://dec.ny.gov/things-to-do/freshwater-fishing/regulations/great-lakes-tributaries",
    },
    sections: [
      {
        id: "lower_genesee_harbor_audited",
        foundationReachIds: ["lower_genesee_harbor"],
        position: "lower",
        rangeLabel: "Lake Ontario mouth to Route 104",
        spots: [
          namedSpot(
            "lower_genesee_ontario_beach",
            "Ontario Beach Park / Charlotte Pier",
            "50 Beach Avenue, Rochester, NY 14612",
            ["shore_fishing", "walk_in"],
            "Monroe County's current park listing identifies fishing as an allowed activity at the west-side mouth park and pier.",
            "Monroe County Parks — Ontario Beach Park",
            "https://www.monroecounty.gov/parks-ontariobeach",
            "Park hours and pier, wave, ice, construction, or closure conditions can change; check posted access before fishing.",
          ),
          sourcedCoordinateSpot(
            "lower_genesee_port_rochester_launch",
            "Port of Rochester Marina Public Launch",
            43.254159,
            -77.609155,
            ["boat_ramp"],
            "NYSDEC's current Monroe County launch inventory identifies the municipal hard-surface launch serving the Genesee River/Lake Ontario harbor.",
            "NYSDEC Boat Launch Sites for Monroe County",
            "https://dec.ny.gov/things-to-do/boating/launch-sites/monroe-county",
            "This is boat access, not a promise of bank fishing, safe navigation, ramp availability, or suitable lake/river conditions.",
          ),
        ],
      },
      {
        id: "lower_genesee_upper_audited",
        foundationReachIds: ["lower_genesee_gorge", "lower_genesee_falls"],
        position: "upper",
        rangeLabel: "Route 104 to Lower Falls",
        spots: [{
          id: "lower_genesee_seth_green",
          name: "Seth Green–Lower Falls Public Fishing Area",
          accessKinds: ["shore_fishing", "walk_in"],
          detail:
            "NYSDEC identifies parking from Seth Green Drive and a public fishing area below the natural Lower Falls endpoint.",
          caution:
            "The gorge is steep and flow can be powerful; seasonal hours apply and the PFR map is not survey quality.",
          sourceLabel: "NYSDEC Lower Genesee River Public Fishing Rights",
          sourceUrl: "https://dec.ny.gov/sites/default/files/pfrgeneseriv.pdf",
          sourceLocator:
            "On page 1, find Directions to the Seth Green–Lower Falls Public Fishing Area.",
          verifiedOn: "2026-08-31",
        }],
      },
    ],
  },
  green: {
    riverId: "green",
    riverName: "Green/Duwamish River",
    supportedStates: ["WA"],
    orientationNote:
      "Only audited public fishing access is listed. The tidal Duwamish has no accepted Spot Finder entry here, and the Highway 18–Auburn-Black Diamond Road closure is omitted. Upper-river access is withheld because its salmon season does not align with the full fall run window.",
    safetyLink: {
      label: "CHECK CURRENT WDFW EMERGENCY RULES →",
      url: WA_EMERGENCY_RULES,
    },
    sections: [
      {
        id: "green_lower_audited",
        foundationReachIds: ["green_middle_auburn"],
        position: "lower",
        rangeLabel:
          "Tukwila International Boulevard to South 212th Street Bridge",
        eligibleSpecies: ["chinook_salmon", "coho_salmon"],
        spots: [
          namedSpot(
            "green_three_friends",
            "Three Friends Fishing Hole",
            "19970 Russell Road, Kent, WA 98032",
            ["shore_fishing", "walk_in"],
            "City of Kent riverfront fishing park with Green River Trail access, parking, seasonal restrooms, and dawn-to-dusk hours.",
            "City of Kent Parks",
            "https://www.kentwa.gov/departments/kent-parks/parks-places/parks-trails/three-friends-fishing-hole",
            "Current 2026 emergency rules close Green River Chinook retention through December 14. Check the selected species, current reach season, and posted park conditions before fishing.",
          ),
        ],
      },
      {
        id: "green_middle_audited",
        foundationReachIds: ["green_middle_auburn"],
        position: "middle",
        rangeLabel: "South 212th Street Bridge to Highway 18 Eastbound Bridge",
        eligibleSpecies: ["chinook_salmon", "coho_salmon"],
        spots: [
          namedSpot(
            "green_van_dorens_landing",
            "Van Doren's Landing",
            "21901 Russell Road, Kent, WA 98032",
            ["carry_in", "walk_in"],
            "Reopened City of Kent riverfront park with parking, Green River Trail access and a ramp for hand-carried boats.",
            "City of Kent",
            "https://www.kentwa.gov/departments/kent-parks/parks-places/parks-trails/van-doren-s-landing-park",
            "This is a hand-carry ramp, not a trailered boat launch or blanket shore-fishing designation. Check current Green River seasons, emergency rules and posted park conditions.",
            "2026-09-08",
          ),
          namedSpot(
            "green_fenster",
            "Fenster Nature Park",
            "2033 4th Street SE, Auburn, WA 98002",
            ["shore_fishing", "walk_in"],
            "City of Auburn public fishing access with a gravel trail and direct Green River access; park hours are dawn to dusk.",
            "City of Auburn Parks",
            "https://www.auburnwa.gov/cms/one.aspx?pageId=15353473&portalId=11470638",
            "The river is closed from the Highway 18 Eastbound Bridge to Auburn-Black Diamond Road. Stay downstream of that boundary and obey posted bank restrictions.",
          ),
        ],
      },
    ],
  },
  puyallup: {
    riverId: "puyallup",
    riverName: "Puyallup River",
    supportedStates: ["WA"],
    orientationNote:
      "No lower-river public sport-fishing access survived the source audit. The first listed section begins above the signed Clarks Creek exclusion; Tacoma shoreline material says the lower river has no general-public waterfront facilities.",
    safetyLink: {
      label: "CHECK CURRENT WDFW EMERGENCY RULES →",
      url: WA_EMERGENCY_RULES,
    },
    sections: [
      {
        id: "puyallup_middle_audited",
        foundationReachIds: ["puyallup_middle"],
        position: "middle",
        rangeLabel: "400 feet upstream of Clarks Creek to East Main Bridge",
        eligibleSpecies: ["chinook_salmon", "coho_salmon"],
        spots: [
          sourceMappedSpot(
            "puyallup_riverwalk",
            "Puyallup Riverwalk Fishing Access",
            ["shore_fishing", "walk_in"],
            "City riverfront trail with gated pedestrian access to the riverbank and multiple fishing-access locations.",
            "City of Puyallup shoreline inventory",
            "https://www.puyallupwa.gov/DocumentCenter/View/1552/Shoreline-Inventory-and-Characterization-PDF",
            "On document page 50, find “Riverfront Trail”; the source describes riverbank gates and fishing access along the trail.",
            "The river is closed from 400 feet below to 400 feet above Clarks Creek. Use only signed public gates outside that exclusion; do not cross levee fencing elsewhere.",
          ),
        ],
      },
      {
        id: "puyallup_upper_audited",
        foundationReachIds: ["puyallup_upper_salmon"],
        position: "upper",
        rangeLabel: "East Main Bridge to Carbon River",
        eligibleSpecies: ["chinook_salmon", "coho_salmon"],
        spots: [
          namedSpot(
            "puyallup_riverside_park",
            "Riverside Park Boat Slide",
            "Riverside Drive East and 78th Street Court East, Sumner, WA 98390",
            ["carry_in"],
            "Pierce County hand-launch and takeout for kayaks, drift boats and inflatable rafts, with a parking area on the Puyallup River.",
            "Pierce County Parks",
            "https://www.piercecountywa.gov/1331/Riverside-Park",
            "Permit required with at least 24-hour advance notice. The boat slide is available March 1 through October 31; gates and river conditions can further restrict use. The county also signals a future closure or relocation, so verify current access before travel.",
            "2026-09-08",
          ),
          sourcedCoordinateSpot(
            "puyallup_weiss",
            "Weiss",
            47.15096147932,
            -122.2212825344,
            ["boat_ramp", "shore_fishing"],
            "WDFW water-access area with parking and an unimproved boat ramp; vehicle access is limited to regulated sport-fishing seasons.",
            "Washington Department of Fish and Wildlife",
            "https://wdfw.wa.gov/places-to-go/water-access-sites/weiss-220",
            "Verify the ramp and river approach on arrival. Glacial flow can be swift, cold, silty, and hazardous.",
          ),
        ],
      },
    ],
  },
  bear_creek_manistee: {
    riverId: "bear_creek_manistee",
    riverName: "Bear Creek (Manistee)",
    supportedStates: ["MI"],
    orientationNote:
      "The inventory is intentionally limited to the two official primary access areas named for the 6.5-mile National Scenic River corridor. Most intervening frontage is not represented as public access.",
    sections: [
      {
        id: "bear_creek_lower_access",
        foundationReachIds: ["bear_creek_lower"],
        position: "lower",
        rangeLabel: "Manistee confluence to River Road access area",
        spots: [
          namedSpot(
            "bear_creek_river_road",
            "Bear Creek River Access Site",
            "Bear Creek River Access Site, River Road, Brethren, MI",
            ["shore_fishing", "walk_in"],
            "Official primary access near the lower end of the National Scenic River corridor; a vehicle parking pass is required.",
            "National Wild and Scenic Rivers / U.S. Forest Service",
            "https://www.fws.gov/rivers/river/bear",
            "Use only the signed access and parking area. The listing does not authorize crossing private frontage or imply safe wading or launching.",
            "2026-09-18",
          ),
        ],
      },
      {
        id: "bear_creek_upper_access",
        foundationReachIds: ["bear_creek_upper"],
        position: "upper",
        rangeLabel: "River Road access area to Coates Highway",
        spots: [
          namedSpot(
            "bear_creek_coates",
            "Coates Highway Access",
            "Bear Creek at Coates Highway, Brethren, MI",
            ["shore_fishing", "walk_in"],
            "Officially identified primary access at the northern boundary of the designated Bear Creek corridor.",
            "National Wild and Scenic Rivers / U.S. Forest Service",
            "https://www.fws.gov/rivers/river/bear",
            "This is the River Run and Type 3 upstream boundary. Use only signed public access and do not infer public frontage away from the road crossing.",
            "2026-09-18",
          ),
        ],
      },
    ],
  },
  rogue_mi: {
    riverId: "rogue_mi",
    riverName: "Rogue River",
    supportedStates: ["MI"],
    orientationNote:
      "Sections follow the supported Grand River confluence-to-Rockford Dam corridor. Only government-published parks with explicit river access or fishing use are listed.",
    sections: [
      {
        id: "rogue_lower_access",
        foundationReachIds: ["rogue_lower"],
        position: "lower",
        rangeLabel: "Grand River confluence to Packer Drive",
        spots: [
          namedSpot(
            "rogue_grand_rogue_park",
            "Grand Rogue Park",
            "6400 West River Drive NE, Belmont, MI 49306",
            ["fishing_platform", "carry_in", "walk_in"],
            "Township park at the Rogue–Grand convergence with an accessible fishing dock, accessible Rogue River canoe/kayak launch, parking, paved paths and seasonal facilities.",
            "Plainfield Charter Township",
            "https://www.plainfieldmi.org/Facilities/Facility/Details/Grand-Rogue-Park-3",
            "Park gates and seasonal facilities close on posted schedules; verify launch status, flooding, and current hours before travel.",
            "2026-09-18",
          ),
          namedSpot(
            "rogue_county_park",
            "Rogue River Park",
            "6300 Belshire Avenue NE, Belmont, MI 49306",
            ["shore_fishing", "walk_in"],
            "Kent County park with public trails and officially described easy bank access and fishing along the Rogue River.",
            "Kent County Parks",
            "https://www.kentcountymi.gov/Facilities/Facility/Details/Rogue-River-Park-55",
            "Natural-surface trails, parking, restrooms and hours vary seasonally. The park listing does not establish wading or boat-launch safety.",
            "2026-09-18",
          ),
        ],
      },
      {
        id: "rogue_middle_access",
        foundationReachIds: ["rogue_middle"],
        position: "middle",
        rangeLabel: "Packer Drive to 10 Mile Road",
        spots: [
          sourceMappedSpot(
            "rogue_10_mile_bridge",
            "10 Mile Road Bridge Access",
            ["walk_in"],
            "Road-crossing access at the upstream boundary of the supported middle reach. Michigan DNR's Rogue River plan identifies bridge and culvert crossings as public river access.",
            "Michigan DNR Rogue River Natural River Plan",
            DNR_ROGUE_RIVER_PLAN,
            "In the Ownership and Accessibility section on document page 10, find the statement that public river access can be gained at bridge and culvert crossings.",
            "No dedicated parking, developed bank, or safe winter entry is claimed. Confirm current signs, road-shoulder parking legality, ice, and private-property boundaries before leaving the road right-of-way.",
            "2026-09-25",
          ),
        ],
      },
      {
        id: "rogue_upper_access",
        foundationReachIds: ["rogue_upper_tailwater"],
        position: "upper",
        rangeLabel: "10 Mile Road to Rockford Dam",
        spots: [
          sourceMappedSpot(
            "rogue_richardson_sowerby",
            "Richardson-Sowerby Park",
            ["fishing_platform", "shore_fishing", "walk_in"],
            "City riverfront park immediately below Rockford Dam with public pathways, fishing docks, parking access and connections to the White Pine Trail.",
            "City of Rockford 2024–2028 Recreation Plan",
            "https://cms7files1.revize.com/rockford/2024%20Rockford%20Recreation%20Plan-DRAFT%2012-7-23.pdf",
            "Find Richardson-Sowerby Park and the completed Rogue River Trail Network / fishing-dock improvements in the linked city plan.",
            "Obey every dam-safety barrier, posted closure and park rule. A public park does not authorize fishing from or approaching the dam structure.",
            "2026-09-18",
          ),
        ],
      },
    ],
  },
  cowlitz: {
    riverId: "cowlitz",
    riverName: "Cowlitz River",
    supportedStates: ["WA"],
    orientationNote:
      "Sections follow the supported mouth-to-Barrier corridor. Under the 2026-27 permanent fall rules, Chinook shown here are release-only context; verify current emergency rules before fishing. The upper section stops outside every posted Barrier Dam and hatchery exclusion, and public access does not authorize fishing inside a closed boundary.",
    safetyLink: {
      label: "CHECK CURRENT WDFW EMERGENCY RULES →",
      url: WA_EMERGENCY_RULES,
    },
    sections: [
      {
        id: "cowlitz_lower_audited",
        foundationReachIds: ["cowlitz_lower"],
        position: "lower",
        rangeLabel: "Mouth boundary markers to Lexington Bridge",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          namedSpot(
            "cowlitz_gerhart_gardens",
            "Gerhart Gardens Park",
            "200 Freedom Way, Longview, WA 98632",
            ["shore_fishing", "boat_ramp", "walk_in"],
            "City of Longview park on the Cowlitz with fishing, a boat launch, parking-area access, and restrooms.",
            "City of Longview Parks",
            "https://www.mylongview.com/Facilities/Facility/Details/Gerhart-Gardens-Park-9",
            "Confirm launch condition and posted park rules before using the river edge.",
          ),
        ],
      },
      {
        id: "cowlitz_middle_audited",
        foundationReachIds: ["cowlitz_middle"],
        position: "middle",
        rangeLabel: "Lexington Bridge to Mill Creek",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          namedSpot(
            "cowlitz_cook_ferry",
            "Cook Ferry Trail System",
            "Cook Ferry Road off Westside Highway, Castle Rock, WA",
            ["shore_fishing", "walk_in"],
            "Cowlitz County trail system with 2.5 miles along the river, three trailheads, parking, a restroom, and officially described fishing opportunities.",
            "Cowlitz County Parks",
            "https://www.co.cowlitz.wa.us/2280/Cook-Ferry-Trail-System",
            "Use designated trailheads and parking; the listing does not authorize entry onto adjoining property.",
          ),
          namedSpot(
            "cowlitz_al_helenberg",
            "Al Helenberg Memorial Boat Launch",
            "240 North County Drive, Castle Rock, WA 98611",
            ["boat_ramp", "carry_in"],
            "City-owned Cowlitz River facility with a two-lane concrete ramp, boarding floats, paved parking, restroom and canoe/kayak slip.",
            "City of Castle Rock",
            "https://www.ci.castle-rock.wa.us/download/MemorialBoatLaunch/7_Mitigation-Plan_Boat-Launch-Dredging.pdf",
            "Strong current and recurring sediment or woody debris can limit safe ramp use; confirm maintenance status and river conditions before launching.",
            "2026-09-08",
          ),
          sourceMappedSpot(
            "cowlitz_hog_island",
            "Hog Island Access",
            ["shore_fishing", "carry_in", "walk_in"],
            "County-documented primitive Cowlitz River bank-fishing and kayak/small-boat access six miles north of Castle Rock.",
            "Cowlitz County Comprehensive Parks Plan",
            "https://www.co.cowlitz.wa.us/DocumentCenter/View/35527/Parks-Comp-Plan-Final",
            "Find “Hog Island Access” in the linked county parks plan.",
            "Primitive road and shoreline access with no developed parking lot and very limited parking; verify the entrance and conditions before travel.",
            "2026-09-08",
          ),
          sourcedCoordinateSpot(
            "cowlitz_olequa_crossing",
            "Olequa Crossing",
            46.3678,
            -122.9342,
            ["boat_ramp", "shore_fishing"],
            "WDFW-managed Cowlitz River access with a concrete ramp, parking and restroom, open year-round unless posted otherwise.",
            "Washington Department of Fish and Wildlife",
            "https://wdfw.wa.gov/places-to-go/water-access-sites/olequa-crossing-322",
            "A Discover Pass or qualifying Vehicle Access Pass may be required. There is no boarding float; verify ramp, river and closure conditions before use.",
            "2026-09-08",
          ),
        ],
      },
      {
        id: "cowlitz_upper_audited",
        foundationReachIds: ["cowlitz_barrier_reach"],
        position: "upper",
        rangeLabel: "Mill Creek to posted markers below Barrier Dam",
        eligibleSpecies: ["chinook_salmon", "coho_salmon", "steelhead"],
        spots: [
          sourcedCoordinateSpot(
            "cowlitz_wallace_bar",
            "Wallace Bar",
            46.4061169989,
            -122.93182599982,
            ["shore_fishing", "walk_in"],
            "WDFW sport-fishing easement with parking and a signed 25-foot public strip extending along nearly two miles of riverbank.",
            "Washington Department of Fish and Wildlife",
            "https://wdfw.wa.gov/places-to-go/water-access-sites/wallace-bar-323",
            "This is a narrow easement on private property. Remain inside the signed WDFW strip; the adjacent lake and neighboring land are not public.",
          ),
          namedSpot(
            "cowlitz_toledo_launch",
            "Toledo Boat Launch",
            "100 Front Street, Toledo, WA 98591",
            ["boat_ramp", "shore_fishing"],
            "City-operated year-round public Cowlitz River launch with fishing access and nearby parking.",
            "City of Toledo",
            "https://www.toledowa.us/1367/Boat-Launch-Details",
            "Launch fees apply; the city currently lists $5 daily and $40 annual passes. High water, debris, weather or maintenance can temporarily close the launch.",
            "2026-09-08",
          ),
          sourcedCoordinateSpot(
            "cowlitz_blue_creek",
            "Blue Creek",
            46.48387492385,
            -122.73107350254,
            ["fishing_platform", "walk_in"],
            "WDFW-listed Cowlitz Trout Hatchery access with parking and three ADA fishing platforms, managed by Tacoma Power.",
            "Washington Department of Fish and Wildlife",
            "https://wdfw.wa.gov/places-to-go/water-access-sites/blue-creek-268",
            "A 100-foot hatchery-outfall exclusion applies except within the posted disability-access exception. Obey every marker and current eligibility rule.",
          ),
          sourcedCoordinateSpot(
            "cowlitz_barrier_dam",
            "Barrier Dam",
            46.51591932042,
            -122.6373703957,
            ["boat_ramp", "fishing_platform"],
            "Tacoma Power access with parking, restrooms, a no-fee launch, and an ADA-accessible fishing ramp at the terminal lower-river facility.",
            "Tacoma Public Utilities",
            "https://www.mytpu.org/community-environment-parks/hydropower-natural-resources/cowlitz-river-project/cowlitz-fisheries-programs/cowlitz-salmon-hatchery/",
            "Fishing is closed from 400 feet or posted markers below Barrier Dam through the upstream intake boundary. Use only the posted fishing area outside exclusions and observe seasonal access hours.",
          ),
        ],
      },
    ],
  },
};

export function riverRunSpotFinderForRiver(
  riverId: string | undefined,
  species?: string,
  state?: string,
  season?: string,
): RiverSpotFinder | undefined {
  if (!riverId) return undefined;
  const finder = RIVER_RUN_SPOT_FINDERS[riverId];
  if (!finder || finder.riverRunAligned === false) return undefined;
  if (
    state && finder.supportedStates && !finder.supportedStates.includes(state)
  ) {
    return undefined;
  }
  const sections = species
    ? finder.sections.filter((section) =>
      !section.eligibleSpecies ||
      section.eligibleSpecies.includes(species as RiverAccessSpecies)
    )
    : finder.sections;
  if (species === "steelhead") {
    const winterOnly = ["cowlitz", "north_umpqua", "umpqua_mainstem"].includes(riverId);
    if (winterOnly && season !== "winter") return undefined;
    if (season === "winter") {
      // Upper Fly ends November 30. Exclude Trail Creek Forks, the
      // barrier-adjacent US 35 approach and the upper access corridor.
      const excluded = new Set([
        "salmon_ny_upper_fly",
        "trail_creek_forks",
        "trail_creek_us35",
      ]);
      const winterSections = sections
        .filter((section) => section.id !== "trail_creek_upper_access")
        .map((section) => ({
          ...section,
          ...(section.id === "trail_creek_barrier_corridor"
            ? { rangeLabel: "U.S. 12 toward the Springland closure" }
            : {}),
          spots: section.spots.filter((spot) => !excluded.has(spot.id)),
        }))
        .filter((section) => section.spots.length > 0);
      if (!winterSections.length) return undefined;
      const note = riverId === "cowlitz"
        ? "Review the current WDFW emergency rules and posted hatchery and Barrier Dam boundaries before fishing."
        : riverId === "trail_creek"
        ? "Avoid the closed stretch from 100 feet above the sea lamprey barrier downstream to the country club property line at Springland Avenue. Use signed public access and check current Indiana rules."
        : finder.orientationNote;
      return { ...finder, orientationNote: note, sections: winterSections };
    }
  }
  return sections.length > 0 ? { ...finder, sections } : undefined;
}

export const RIVER_ACCESS_GENERAL_WARNING =
  "Access, roads, hours, fees, water levels and closures can change. A listed access name does not guarantee legal parking, safe wading, open roads or permission to cross neighboring land. Use the linked source, current regulations and every posted sign to research the site before traveling.";

export const RIVER_ACCESS_CLOSURES_URL = DNR_CLOSURES;
