import { BETSIE_NOAA_BASELINE } from "./betsieNoaaBaseline.generated.ts";
import { UNGAUGED_NOAA_BASELINE } from "./ungaugedNoaaBaseline.generated.ts";

export const BETSIE_NOAA_REACHES = [
  {
    // Mainstem upstream of Betsie Lake and downstream of the Adams Road area.
    name: "Betsie Lake–US-31",
    modelReachId: 12228511,
    monthlyBaselines: BETSIE_NOAA_BASELINE[12228511],
  },
  {
    // Mainstem below Homestead through the US-31 crossing. The modeled line
    // continues west of the bridge. Spot Finder owns the fishing boundaries.
    name: "US-31–Homestead",
    modelReachId: 12228557,
    monthlyBaselines: BETSIE_NOAA_BASELINE[12228557],
  },
] as const;

type ExpansionReachId = keyof typeof UNGAUGED_NOAA_BASELINE;

function reach(name: string, modelReachId: ExpansionReachId) {
  return {
    name,
    modelReachId,
    monthlyBaselines: UNGAUGED_NOAA_BASELINE[modelReachId],
  };
}

export const RIVER_RUN_NOAA_MODELED_REACHES = {
  betsie: {
    reaches: BETSIE_NOAA_REACHES,
    scope:
      "NOAA estimates main-channel flow below Homestead. Field checks at US-31 showed large errors in estimated CFS.",
  },
  bear_creek_manistee: {
    reaches: [
      reach("Lower Bear Creek", 12121764),
      reach("Upper Bear Creek", 12121770),
    ],
    scope:
      "NOAA estimates Bear Creek flow between Coates Highway and the Manistee confluence. Mainstem Manistee levels can affect the creek mouth.",
  },
  platte: {
    reaches: [
      reach("Below El Dorado", 12228521),
      reach("Lower Weir approach", 12228493),
    ],
    scope:
      "NOAA estimates lower Platte flow below Platte Lake and the Lower Weir. It cannot resolve Lake Michigan backwater or changing conditions at the outlet.",
  },
  root: {
    reaches: [
      reach("Downtown Racine", 12169285),
      reach("Lincoln Park reach", 12169283),
    ],
    scope:
      "NOAA estimates Root River channel flow through Racine. Lake Michigan can change harbor water levels independently of river discharge.",
  },
  bois_brule: {
    reaches: [
      reach("Lower Brule", 1797969),
      reach("Rapids reach", 1798245),
      reach("Above County Hwy FF", 1798615),
    ],
    scope:
      "NOAA estimates main-channel flow on the Bois Brule below Highway 2. The fishway and Lake Superior can affect conditions at specific spots.",
  },
  oak_orchard: {
    reaches: [
      reach("Below Marsh Creek", 15561175),
      reach("Below Waterport Dam", 15561181),
    ],
    scope:
      "NOAA estimates routed flow in the main channel below Waterport Dam. Actual dam releases and lake backwater can differ from the modeled pattern.",
  },
  lower_genesee: {
    reaches: [
      reach("Lower Genesee harbor", 15537877),
      reach("Falls to lower gorge", 15537879),
    ],
    scope:
      "NOAA estimates routed discharge downstream of Lower Falls. Power operations and Lake Ontario can change local tailwater and harbor conditions.",
  },
} as const;
