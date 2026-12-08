import type { SharedEngineRequest } from "../../howFishingEngine/contracts/input.ts";
import { smoothWeatherTransition } from "../../howFishingEngine/score/engineScoreMath.ts";
import { freshwaterWeatherRegime } from "../../howFishingEngine/timing/freshwaterWeatherRegime.ts";
import { buildFreshwaterTimingPlan } from "../../howFishingEngine/timing/freshwaterWindows.ts";
import { surfaceOpportunity } from "./surfaceOpportunity.ts";
import type { RecommenderRequest } from "../contracts/input.ts";
import { FLY_ARCHETYPES_V4 } from "../v4/candidates/flies.ts";
import { LURE_ARCHETYPES_V4 } from "../v4/candidates/lures.ts";
import type {
  ArchetypeProfileV4,
  ConditionTag,
  SeasonalRowV4,
} from "../v4/contracts.ts";
import type {
  CandidateSide,
  DailyPickCandidate,
} from "./buildCandidatePool.ts";
import type { DailyScenario } from "./buildDailyScenario.ts";
import type { CandidateScore } from "./scoreCandidate.ts";
import type {
  DailyPicksFamilyDiversitySideDiagnostics,
  DailyPicksFinalistPoolSlotDiagnostics,
  DailyPicksVariant,
} from "./selectDailyPicks.ts";

export type SeasonAnchor = { row: SeasonalRowV4; share: number };

const ramp = smoothWeatherTransition;
const catalog = { lure: LURE_ARCHETYPES_V4, fly: FLY_ARCHETYPES_V4 };

// Everyday tools get their own draw when they fit the weather and the trip.
// Specialists remain available in the general draw or their explicit window.
const everyday = {
  largemouth_bass: {
    lure: new Set([
      "texas_rigged_soft_plastic_craw",
      "weightless_stick_worm",
      "compact_flipping_jig",
      "finesse_jig",
      "squarebill_crankbait",
      "spinnerbait",
      "bladed_jig",
      "paddle_tail_swimbait",
      "suspending_jerkbait",
      "lipless_crankbait",
      "swim_jig",
    ]),
    fly: new Set([
      "clouser_minnow",
      "deceiver",
      "woolly_bugger",
      "game_changer",
      "unweighted_baitfish_streamer",
      "popper_fly",
      "warmwater_crawfish_fly",
    ]),
  },
  smallmouth_bass: {
    lure: new Set([
      "ned_rig",
      "tube_jig",
      "big_smallmouth_tube",
      "drop_shot_minnow",
      "hair_jig",
      "paddle_tail_swimbait",
      "suspending_jerkbait",
      "finesse_jig",
      "casting_spoon",
    ]),
    fly: new Set([
      "clouser_minnow",
      "woolly_bugger",
      "crawfish_streamer",
      "warmwater_crawfish_fly",
      "sculpin_streamer",
      "slim_minnow_streamer",
      "unweighted_baitfish_streamer",
    ]),
  },
  northern_pike: {
    lure: new Set([
      "large_bucktail_spinner",
      "casting_spoon",
      "pike_spinnerbait",
      "pike_jerkbait",
      "large_profile_pike_swimbait",
      "weedless_spoon",
      "pike_jig_and_plastic",
    ]),
    fly: new Set([
      "pike_bunny_streamer",
      "large_articulated_pike_streamer",
      "deceiver",
      "pike_flash_fly",
      "clouser_minnow",
      "game_changer",
    ]),
  },
  trout: {
    lure: new Set([
      "inline_spinner",
      "casting_spoon",
      "hair_jig",
      "suspending_jerkbait",
      "small_floating_trout_plug",
    ]),
    fly: new Set([
      "woolly_bugger",
      "sculpin_streamer",
      "muddler_sculpin",
      "sculpzilla",
      "slim_minnow_streamer",
      "rabbit_strip_leech",
      "conehead_streamer",
      "zonker_streamer",
    ]),
  },
};

const favorsAction = (pick: ArchetypeProfileV4) =>
  pick.goal_tags.includes("reliable_action") ||
  pick.goal_tags.includes("versatile_search");
const favorsSize = (pick: ArchetypeProfileV4) =>
  pick.goal_tags.includes("big_fish_upside");
const troutSizeGuidance = new Set<string>([
  "casting_spoon",
  "suspending_jerkbait",
  "sculpin_streamer",
  "muddler_sculpin",
]);
const pikeEverydayFit = (pick: ArchetypeProfileV4) =>
  favorsAction(pick) && !favorsSize(pick);

function goalFit(pick: ArchetypeProfileV4, scenario: DailyScenario): boolean {
  if (scenario.recommendation_goal === "big_fish") {
    return favorsSize(pick) ||
      (scenario.species === "trout" && troutSizeGuidance.has(pick.id));
  }
  return favorsAction(pick) &&
    !pick.goal_tags.includes("high_risk_high_reward");
}

const controlled = (pick: ArchetypeProfileV4) =>
  (pick.column === "bottom" || pick.column === "mid") &&
  (pick.primary_pace === "slow" || pick.secondary_pace === "slow");
const pausable = (pick: ArchetypeProfileV4) =>
  pick.primary_pace === "slow" || pick.secondary_pace === "slow" ||
  pick.condition_tags.includes("cold_slow");

function unit(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  }
  // Avalanche before using the value so adjacent seeds and similar IDs mix.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

function narrow<T>(pool: T[], predicate: (value: T) => boolean): T[] {
  const matches = pool.filter(predicate);
  return matches.length > 0 ? matches : pool;
}

function seasonShare(
  anchors: readonly SeasonAnchor[],
  qualifies: (row: SeasonalRowV4) => boolean,
): number {
  return anchors.reduce(
    (sum, anchor) => sum + (qualifies(anchor.row) ? anchor.share : 0),
    0,
  );
}

function rowHasPresentation(row: SeasonalRowV4, pick: ArchetypeProfileV4) {
  return row.column_range.includes(pick.column) &&
    (!pick.is_surface || row.surface_seasonally_possible) &&
    (row.pace_range.includes(pick.primary_pace) ||
      (pick.secondary_pace != null &&
        row.pace_range.includes(pick.secondary_pace)));
}

function isAuthored(row: SeasonalRowV4, pick: ArchetypeProfileV4): boolean {
  return pick.gear_mode === "lure"
    ? row.primary_lure_ids.some((id) => id === pick.id)
    : row.primary_fly_ids.some((id) => id === pick.id);
}

function forageFit(row: SeasonalRowV4, pick: ArchetypeProfileV4): boolean {
  return pick.forage_tags.includes(row.primary_forage) ||
    (row.secondary_forage != null &&
      pick.forage_tags.includes(row.secondary_forage));
}

export function dailyPoolWeather(
  req: RecommenderRequest,
  scenario: DailyScenario,
) {
  // The edge adapter supplies this normalized environment alongside raw wind.
  const env = req.env_data as SharedEngineRequest["environment"];
  const regime = freshwaterWeatherRegime({
    ...req.location,
    context: req.context,
    environment: env,
    data_coverage: {},
  });
  const hours = env.freshwater_timing_hours ?? [];
  const timing = buildFreshwaterTimingPlan(env, regime);
  const usable = hours.filter((hour) =>
    hour.storm === false && (hour.gustMph ?? 0) < 35 &&
    timing.slots.some((slot) =>
      hour.minute < slot.end && hour.minute + 60 > slot.start
    )
  );
  const peak = timing.slots.reduce(
    (best, slot) => Math.max(best, slot.quality),
    0,
  );
  const bestHours = usable.map((hour) => ({
    hour,
    // Weight broadly useful hours while letting distinctly better windows count more.
    weight: Math.max(
      ...timing.slots.filter((slot) =>
        hour.minute < slot.end && hour.minute + 60 > slot.start
      ).map((slot) => Math.exp(2 * (slot.quality - peak))),
    ),
  }));
  function windowMean(
    value: (hour: typeof hours[number]) => number | undefined,
  ) {
    let sum = 0;
    let weight = 0;
    for (const entry of bestHours) {
      const reading = value(entry.hour);
      if (reading == null || !Number.isFinite(reading)) continue;
      sum += reading * entry.weight;
      weight += entry.weight;
    }
    return weight > 0 ? sum / weight : null;
  }
  const wind = windowMean((hour) => hour.windMph) ?? env.wind_speed_mph ??
    scenario.daylight_wind_mph;
  const cloud = windowMean((hour) => hour.cloudPct) ?? env.cloud_cover_pct ??
    (scenario.light_mode === "low_light" ? 85 : 45);
  const today = env.daily_mean_air_temp_f ?? env.current_air_temp_f;
  const prior = env.prior_day_mean_air_temp_f;
  const older = env.day_minus_2_mean_air_temp_f ?? prior;
  const delta = today == null || prior == null || older == null
    ? 0
    : today - (0.65 * prior + 0.35 * older);
  const cold = Math.max(
    ramp(0.08, 0.88, regime.cold),
    scenario.thermal_mode === "cold_slow" && today == null ? 0.72 : 0,
  );
  const cooling = 0.82 * ramp(3, 12, -delta) * (1 - regime.heat);
  const hotHigh = env.daily_high_air_temp_f ?? today;
  const pikeHeat = scenario.species === "northern_pike" && hotHigh != null
    ? ramp(76, 91, hotHigh) * (0.60 + 0.40 * regime.heat)
    : 0;
  const troutHeat = scenario.species === "trout" && hotHigh != null
    ? ramp(74, 87, hotHigh)
    : 0;
  const hold = Math.max(cold, cooling, 0.65 * regime.heat, pikeHeat, troutHeat);
  const breeze = wind == null ? 0 : ramp(5, 14, wind);
  const windSearch = breeze * (1 - 0.86 * Math.max(cold, cooling));
  const warmth = Math.max(
    ramp(1, 8, delta) * (1 - 0.75 * cold) * (1 - regime.heat),
    0.50 * regime.warmth * ramp(
      0,
      9,
      (windowMean((hour) => hour.airTempF) ?? today ?? 0) - (today ?? 0),
    ),
  );
  const runoff = scenario.water_type === "freshwater_river"
    ? 0.72 * ramp(0.35, 1.75, env.precip_24h_in ?? 0) +
      0.28 * ramp(0.8, 3.2, env.precip_72h_in ?? 0)
    : 0;
  const thermalSurfaceFit = Math.min(
    1 - ramp(0.32, 0.82, cold),
    1 - ramp(0.56, 0.98, Math.max(pikeHeat, troutHeat)),
    1 - ramp(0.32, 0.81, cooling),
    1 - 0.75 * runoff,
  );
  const topwater = surfaceOpportunity({
    env,
    timing,
    species: scenario.species,
    fallbackWind: wind,
    fallbackCloud: cloud,
    today,
    coldExposure: regime.cold,
    heatExposure: Math.max(regime.heat, pikeHeat, troutHeat),
    thermalFit: thermalSurfaceFit,
  });
  return {
    wind,
    cold,
    cooling,
    hold,
    surface: topwater.backup,
    surfaceLead: topwater.lead,
    surfaceWindows: topwater.windows,
    windSearch,
    warmth,
    runoff,
  };
}

type PoolWeather = ReturnType<typeof dailyPoolWeather>;

function weatherFit(pick: ArchetypeProfileV4, weather: PoolWeather): number {
  if (pick.is_surface) return weather.surface;
  const slowEnough = pausable(pick);
  const upper = pick.column === "upper";
  return Math.min(
    upper ? 1 - 0.84 * weather.hold : 1,
    slowEnough ? 1 : 1 - 0.82 * Math.max(weather.cold, weather.cooling),
    pick.primary_pace === "fast" && pick.secondary_pace !== "slow"
      ? 1 - ramp(0.40, 0.90, Math.max(weather.cold, weather.cooling))
      : 1,
  );
}

function seasonalCandidate(args: {
  pick: ArchetypeProfileV4;
  row: SeasonalRowV4;
  anchors: readonly SeasonAnchor[];
  weather: PoolWeather;
  key: string;
  goal: DailyScenario["recommendation_goal"];
  clarity: DailyScenario["water_clarity"];
}): DailyPickCandidate | null {
  const { pick, row, anchors, weather, key } = args;
  const specialist = pick.goal_tags.includes("high_risk_high_reward");
  const exclusions: readonly string[] | undefined = pick.gear_mode === "lure"
    ? row.excluded_lure_ids
    : row.excluded_fly_ids;
  if (
    !pick.species_allowed.includes(row.species) ||
    !pick.water_types_allowed.includes(row.water_type) ||
    exclusions?.includes(pick.id) ||
    (specialist && (!pick.clarity_strengths.includes(args.clarity) ||
      (args.goal === "all_purpose" && !favorsAction(pick))))
  ) return null;

  const season = seasonShare(
    anchors,
    (anchor) => rowHasPresentation(anchor, pick),
  );
  if (season <= 0) return null;
  const authored = seasonShare(
    anchors,
    (anchor) => rowHasPresentation(anchor, pick) && isAuthored(anchor, pick),
  );
  const fit = weatherFit(pick, weather);
  if (fit <= 0) return null;
  const roll = unit(`${key}|${pick.id}`);
  // Candidates unique to one month enter or leave gradually. Keep qualified
  // non-surface crossover options available to fill a shallow pool.
  if (roll < Math.min(authored, fit)) {
    return { side: pick.gear_mode, profile: pick, source: "row" };
  }
  if (
    (pick.gear_mode === "lure" ? row.primary_lure_ids : row.primary_fly_ids)
      .length < 2
  ) {
    return null;
  }
  const supportedCrossover = seasonShare(
    anchors,
    (anchor) => rowHasPresentation(anchor, pick) && forageFit(anchor, pick),
  );
  if (
    !pick.is_surface &&
    (row.species === "largemouth_bass" || row.species === "smallmouth_bass") &&
    roll < Math.min(
        Math.max(authored, 0.56 * supportedCrossover),
        fit,
      ) &&
    (favorsAction(pick) || favorsSize(pick))
  ) {
    return { side: pick.gear_mode, profile: pick, source: "catalog_backfill" };
  }
  return null;
}

function preference(args: {
  pool: DailyPickCandidate[];
  weather: PoolWeather;
  scenario: DailyScenario;
  anchors: readonly SeasonAnchor[];
  key: string;
  backup: boolean;
}): DailyPickCandidate[] {
  const { pool, weather, scenario, anchors, key, backup } = args;
  const has = (pick: ArchetypeProfileV4, ...tags: ConditionTag[]) =>
    tags.some((tag) => pick.condition_tags.includes(tag));
  const dirty = scenario.water_clarity !== "clear";
  const classicTrout = scenario.species === "trout" && !dirty &&
    scenario.recommendation_goal === "all_purpose";

  const weatherRoll = unit(`${key}|weather`);
  const conditionalSurface = backup && weather.surface > 0 &&
      unit(`${key}|surface-window`) < 0.16 * weather.surface
    ? pool.filter(({ profile }) => profile.is_surface)
    : [];
  let suited = pool;
  if (conditionalSurface.length > 0) {
    suited = conditionalSurface;
  } else if (weatherRoll < weather.hold) {
    suited = narrow(suited, ({ profile }) =>
      controlled(profile) ||
      (profile.column === "mid" && pausable(profile)));
  } else if (weatherRoll < weather.runoff) {
    suited = narrow(
      suited,
      ({ profile }) =>
        has(profile, "current_swing", "runoff_streamer", "dirty_vibration") ||
        (profile.column !== "surface" && controlled(profile)),
    );
  } else if (weatherRoll < weather.windSearch) {
    suited = narrow(
      suited,
      ({ profile }) =>
        has(profile, "wind_reaction", "open_water_search") ||
        (dirty && has(profile, "dirty_vibration")),
    );
  } else if (
    weatherRoll < (backup ? weather.surface : weather.surfaceLead) * 0.32
  ) {
    suited = narrow(suited, ({ profile }) =>
      profile.is_surface ||
      has(profile, "calm_surface", "low_light_surface"));
  } else if (weatherRoll < weather.warmth) {
    suited = narrow(
      suited,
      ({ profile }) =>
        has(profile, "warming_search", "open_water_search") ||
        (profile.primary_pace === "medium" && profile.column !== "bottom"),
    );
  } else if (unit(`${key}|season`) < 0.65) {
    const roll = unit(`${key}|anchor`);
    const anchor = anchors.find((entry, index) =>
      index > 0 || roll < entry.share
    )!.row;
    suited = narrow(suited, ({ profile }) =>
      forageFit(anchor, profile) || profile.column === anchor.column_baseline);
  }

  const clarityFit = ({ profile }: DailyPickCandidate) =>
    profile.clarity_strengths.includes(scenario.water_clarity);
  const matchesGoal = ({ profile }: DailyPickCandidate) =>
    goalFit(profile, scenario);
  const bigFish = scenario.recommendation_goal === "big_fish";

  // Weather has already set the lane. Give the common approaches and trip
  // preferences independent chances to narrow the draw without funneling
  // every slot to the same singleton intersection.
  const prefer = (
    choices: DailyPickCandidate[],
    predicate: (candidate: DailyPickCandidate) => boolean,
    single: number,
    label: string,
  ) => {
    const matches = choices.filter(predicate);
    return matches.length >= 2 ||
        (matches.length === 1 && unit(`${key}|${label}-single`) < single)
      ? matches
      : choices;
  };
  const favorSlow = unit(`${key}|slow-tradeoff`) <
    ramp(0.43, 0.80, weather.hold);
  const favorSubsurface = unit(`${key}|runoff-tradeoff`) <
    ramp(0.38, 0.75, weather.runoff);
  const isTrout = scenario.species === "trout";
  const murkyTroutLure = isTrout && scenario.water_clarity === "dirty" &&
    pool[0]?.side === "lure";
  if (!bigFish && scenario.species === "northern_pike" && !backup) {
    const everydayFit = (candidate: DailyPickCandidate) =>
      pikeEverydayFit(candidate.profile) &&
      (!favorSlow || pausable(candidate.profile)) &&
      (scenario.water_clarity === "stained" || clarityFit(candidate));
    if (unit(`${key}|pike-action`) < 0.84) {
      const insideLane = suited.filter(everydayFit);
      const eligible = insideLane.length
        ? insideLane
        : pool.filter(everydayFit);
      if (eligible.length) suited = eligible;
    }
  }
  if (
    bigFish && !backup &&
    (isTrout || scenario.species === "largemouth_bass")
  ) {
    const sizeFit = (candidate: DailyPickCandidate) =>
      matchesGoal(candidate) && (!murkyTroutLure || clarityFit(candidate)) &&
      (!favorSlow || pausable(candidate.profile)) &&
      (!favorSubsurface || (!candidate.profile.is_surface &&
        candidate.profile.column !== "upper"));
    if (unit(`${key}|pb-profile`) < 0.88) {
      const insideLane = suited.filter(sizeFit);
      const eligible = insideLane.length ? insideLane : pool.filter(sizeFit);
      if (eligible.length) suited = eligible;
    }
  }
  if (unit(`${key}|goal`) < (backup ? 0.70 : 0.90)) {
    suited = prefer(suited, matchesGoal, bigFish ? 0.60 : 0.55, "goal");
    if (
      !suited.some(matchesGoal) && (weather.hold < 0.65 || !bigFish) &&
      weather.runoff < 0.48
    ) {
      const fromPool = pool.filter((candidate) =>
        matchesGoal(candidate) && (!murkyTroutLure || clarityFit(candidate))
      );
      if (
        fromPool.length >= 2 &&
        unit(`${key}|goal-alternate`) < (bigFish ? 0.72 : 0.65)
      ) {
        suited = fromPool;
      }
    }
  }
  if (
    scenario.species === "largemouth_bass" &&
    scenario.water_clarity !== "stained"
  ) {
    // The available tactics have already been narrowed by season, weather and
    // goal. Within that set, give visibility a direct effect before drawing.
    suited = narrow(suited, clarityFit);
    const presentation = scenario.water_clarity === "dirty"
      ? "dirty_vibration"
      : "clear_subtle";
    if (
      (scenario.water_clarity === "dirty" || weather.windSearch < 0.55) &&
      unit(`${key}|clarity-presentation`) < (backup ? 0.46 : 0.72)
    ) {
      suited = prefer(
        suited,
        ({ profile }) => profile.condition_tags.includes(presentation),
        0.55,
        "visibility",
      );
    }
  } else if (unit(`${key}|clarity`) < (dirty ? 0.82 : 0.64)) {
    suited = prefer(suited, clarityFit, 0.38, "clarity");
  }
  if (
    (classicTrout && weather.hold >= 0.55) ||
    unit(`${key}|everyday`) < (backup ? 0.54 : 0.68)
  ) {
    suited = prefer(
      suited,
      ({ profile }) =>
        everyday[scenario.species][profile.gear_mode].has(profile.id),
      0.18,
      "everyday",
    );
  }
  return unit(`${key}|authored`) < 0.82
    ? prefer(
      suited,
      (candidate) => candidate.source === "row",
      0.22,
      "authored",
    )
    : suited;
}

function winner(pool: DailyPickCandidate[], key: string): DailyPickCandidate {
  // Draw a family first, then an option within it. A family with several
  // similar catalog entries should not earn extra chances to win.
  const families = [
    ...new Set(pool.map(({ profile }) => profile.family_group)),
  ];
  const family = families.reduce((best, candidate) =>
    unit(`${key}|family|${candidate}`) < unit(`${key}|family|${best}`)
      ? candidate
      : best
  );
  return pool.filter(({ profile }) => profile.family_group === family)
    .reduce((best, candidate) =>
      unit(`${key}|draw|${candidate.profile.id}`) <
          unit(`${key}|draw|${best.profile.id}`)
        ? candidate
        : best
    );
}

function toWireCandidate(
  candidate: DailyPickCandidate,
  scenario: DailyScenario,
): CandidateScore {
  const reasons = scenario.scenario_tags.filter((tag) =>
    candidate.profile.condition_tags.includes(tag)
  ).map((tag) => `condition_tag:${tag}`);
  if (goalFit(candidate.profile, scenario)) {
    const sizedTroutPattern = scenario.species === "trout" &&
      scenario.recommendation_goal === "big_fish" &&
      troutSizeGuidance.has(candidate.profile.id);
    reasons.push(
      `goal:${scenario.recommendation_goal}:${
        sizedTroutPattern ? "size_up" : "pool_fit"
      }`,
    );
  }
  return { ...candidate, score: 0, reasons };
}

export function drawDailySide(args: {
  side: CandidateSide;
  row: SeasonalRowV4;
  anchors: readonly SeasonAnchor[];
  scenario: DailyScenario;
  weather: PoolWeather;
  seed: string;
  poolSeed: string;
  variant: DailyPicksVariant;
  avoidIds?: readonly string[];
}) {
  const { side, row, scenario, weather, anchors } = args;
  const key =
    `${args.seed}|${args.variant}|${row.species}|${row.region_key}|${row.water_type}|${side}`;
  // Keep the weather and seasonal comparisons on the same seed. Give the
  // final draw its own deterministic sequence for each largemouth setup.
  const drawKey = row.species === "largemouth_bass"
    ? `${key}|${scenario.water_clarity}|${scenario.recommendation_goal}`
    : key;
  const candidates = catalog[side].flatMap((pick) => {
    const entry = seasonalCandidate({
      pick,
      row,
      anchors,
      weather,
      key: args.poolSeed,
      goal: scenario.recommendation_goal,
      clarity: scenario.water_clarity,
    });
    return entry ? [entry] : [];
  });
  if (candidates.length < 2) {
    throw new Error(`daily picks insufficient candidates for ${side}`);
  }
  const byId = new Map(
    catalog[side].map((profile) => [String(profile.id), profile]),
  );
  const avoid = new Set(args.variant === "B" ? args.avoidIds : []);
  const fresh = candidates.filter(({ profile }) => !avoid.has(profile.id));
  const previous = [...avoid].flatMap((id) => byId.get(id) ?? []);
  const unusedPresentation = ({ profile }: DailyPickCandidate) =>
    previous.every((prior) =>
      prior.presentation_group !== profile.presentation_group
    );

  // A fresh, trackable lure is a better murky-trout alternative than a
  // different presentation the fish may struggle to find. ID avoidance
  // still runs first, so a small pool can use another plausible tactic.
  const readable = (choices: DailyPickCandidate[]) =>
    side === "lure" && scenario.species === "trout" &&
      scenario.water_clarity === "dirty"
      ? narrow(
        choices,
        ({ profile }) => profile.clarity_strengths.includes("dirty"),
      )
      : choices;
  const surfaceSeason = seasonShare(
    anchors,
    (anchor) => anchor.surface_seasonally_possible,
  );
  const canLead = ({ profile }: DailyPickCandidate) =>
    !profile.is_surface ||
    unit(`${args.poolSeed}|${profile.id}`) <
      weather.surfaceLead * surfaceSeason;
  const availableLeads = candidates.filter(canLead);
  const freshLeads = fresh.filter(canLead);
  const leadChoices = freshLeads.length > 0 ? freshLeads : availableLeads;
  if (leadChoices.length === 0) {
    throw new Error(`daily picks insufficient lead candidates for ${side}`);
  }
  const topPool = preference({
    pool: narrow(
      readable(leadChoices),
      unusedPresentation,
    ),
    weather,
    scenario,
    anchors,
    key: `${key}|lead`,
    backup: false,
  });
  const top = winner(topPool, `${drawKey}|lead`);
  const remaining = candidates.filter(({ profile }) =>
    profile.id !== top.profile.id
  );
  const exactOptions = readable(narrow(
    remaining,
    ({ profile }) => !avoid.has(profile.id),
  ));
  const differentPresentation = (candidate: DailyPickCandidate) =>
    candidate.profile.presentation_group !== top.profile.presentation_group;
  const differentFamily = (candidate: DailyPickCandidate) =>
    candidate.profile.family_group !== top.profile.family_group;
  const complementaryOptions = top.profile.is_surface
    ? narrow(exactOptions, ({ profile }) => !profile.is_surface)
    : exactOptions;
  const backupPool = preference({
    pool: narrow(
      narrow(
        narrow(complementaryOptions, differentFamily),
        differentPresentation,
      ),
      unusedPresentation,
    ),
    weather,
    scenario,
    anchors,
    key: `${key}|backup`,
    backup: true,
  });
  const backup = winner(backupPool, `${drawKey}|backup`);

  const family: DailyPicksFamilyDiversitySideDiagnostics = {
    top_family_group: top.profile.family_group,
    honorable_family_group: backup.profile.family_group,
    different_family_selected: differentFamily(backup),
    different_family_available_in_band: complementaryOptions.some(
      differentFamily,
    ),
  };
  function diagnostic(
    slot: "top" | "honorable",
    pool: DailyPickCandidate[],
  ): DailyPicksFinalistPoolSlotDiagnostics {
    return {
      side,
      slot,
      tier: "credible_fallback",
      selected_tier_pool_size: pool.length,
      expanded_tiers: ["credible_fallback"],
      expanded_pool_size: pool.length,
      pool_size: pool.length,
      finalist_ids: pool.map(({ profile }) => profile.id),
      ...(args.variant === "B" && {
        set_b_after_exact_id_avoidance_pool_size: freshLeads.length > 0
          ? fresh.length
          : Math.min(fresh.length, 1),
        set_b_different_presentation_pool_size:
          fresh.filter(unusedPresentation).length,
        set_b_final_expanded_pool_size: pool.length,
      }),
    };
  }
  return {
    candidates,
    wireCandidates: candidates.map((candidate) =>
      toWireCandidate(candidate, scenario)
    ),
    top: toWireCandidate(top, scenario),
    backup: toWireCandidate(backup, scenario),
    family,
    diagnostics: [
      diagnostic("top", topPool),
      diagnostic("honorable", backupPool),
    ],
  };
}
