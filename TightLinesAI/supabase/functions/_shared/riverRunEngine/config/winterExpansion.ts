// Only independently supported winter corridors enter the public registry.
import type {
  AuditedRiverRunProfile,
  RiverRunConfigurationDocument,
  SpeciesBiologyProfile,
} from "../types.ts";
import { withSeasonalZonePlans } from "./seasonalZonePlans.ts";
import {
  FALL_2026_DRAFT_CONFIGURATION_DOCUMENTS,
  MIDWEST_DRAFT_CONFIGURATION_DOCUMENTS,
  NEW_YORK_CONFIGURATION_DOCUMENTS,
  UMPQUA_CONFIGURATION_DOCUMENTS,
  WASHINGTON_DRAFT_CONFIGURATION_DOCUMENTS,
} from "./onboarding/index.ts";
import { getMovementEngineDefinition } from "./movementEngines.ts";
import { GREAT_LAKES_STEELHEAD_WINTER_HOLDING_BIOLOGY_PROFILE as holding } from "./speciesBiology.ts";
import {
  buildMichiganWinterSteelheadProfile,
  winterActivity,
} from "./winterSteelhead.ts";
import {
  addDays,
  daysBetween,
  resolveActiveRunWindow,
} from "../metrics/dateWindow.ts";
import {
  historicalPresenceFraction,
  scoreFishInRiver,
} from "../scoring/fishInRiver.ts";

const nySource =
  "https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/steelhead-fishing-lake-ontario-tributaries";
const southwest =
  "https://myodfw.com/recreation-report/fishing-report/southwest-zone";
const ny = [
  [
    "salmon_ny",
    "salmon_ny_middle",
    "Pineville air and daylight give limited local context. Check releases separately. No measured flow or water temperature enters Activity.",
  ],
  [
    "oak_orchard",
    "oak_orchard_middle",
    "Waterport weather gives limited local context. Shelby is above the reservoir and dam. Neither flow nor water temperature is scored.",
  ],
  [
    "lower_genesee",
    "lower_genesee_gorge",
    "Rochester air and light give limited context. Upstream gauges above the falls cannot describe gorge hydraulics or water temperature.",
  ],
  [
    "oswego",
    "oswego_terminal_tailwater",
    "Lock 7 discharge and local air give limited context. Power operations and lake backwater can change the tailwater. Water temperature is unmeasured.",
  ],
] as const;

// Dates and ceilings are modeling estimates. The agency sources establish
// seasonality, not numerical strength, catch rates or exact peak dates.
const entries = [
  {
    id: "trail_creek",
    foundation: "trail_creek_fall_chinook",
    source:
      "https://www.in.gov/dnr/fish-and-wildlife/fishing/lake-michigan-fishing/",
    dates: ["10-20", "11-30", "02-01", "02-25", "03-15", "03-24", "03-31"],
    maximum: 6,
    reaches: ["trail_creek_lower_city", "trail_creek_barrier_corridor"],
    scope:
      "Springland discharge and local air cover the barrier corridor only. Temperature history is limited. Summer Skamania returns are separate.",
    basis:
      "Indiana DNR places initial winter returns in mid to late October and most returns in February and March. Coverage stops at Springland. A sectional 6/10 reflects recurring stocked adult returns and limited public frontage without a complete adult count.",
  },
  {
    id: "cowlitz",
    foundation: "cowlitz_fall_chinook",
    source:
      "https://www.mytpu.org/wp-content/uploads/11-27-2026-Weekly-Graphs_2.pdf",
    dates: ["12-15", "01-31", "03-15", "04-10", "04-20", "04-25", "04-30"],
    maximum: 7,
    reaches: ["cowlitz_lower", "cowlitz_middle", "cowlitz_barrier_reach"],
    scope:
      "Castle Rock flow and local air describe the lower river. Verify Blue Creek and barrier conditions separately.",
    basis:
      "Tacoma Power winter adult returns support a later spring crest. Facility returns lag lower river entry and exclude independent summer fish.",
  },
  {
    id: "clackamas",
    foundation: "clackamas_fall_chinook",
    source:
      "https://myodfw.com/recreation-report/fishing-report/willamette-zone",
    dates: ["12-01", "12-31", "02-01", "02-20", "03-10", "03-23", "03-31"],
    maximum: 7,
    reaches: ["clackamas_lower_river", "clackamas_middle_river"],
    scope:
      "Oregon City flow and water temperature represent the lower Clackamas only. The winter corridor stops below River Mill.",
    basis:
      "ODFW identifies a December through March winter return. Exclude reservoir and upper passage assumptions.",
  },
  {
    id: "umpqua_mainstem",
    foundation: "umpqua_mainstem_fall_chinook",
    source: southwest,
    dates: ["12-01", "12-20", "01-15", "02-01", "02-25", "03-15", "03-31"],
    maximum: 6,
    reaches: [
      "umpqua_mainstem_estuary_lower",
      "umpqua_mainstem_middle_elkton",
      "umpqua_mainstem_upper_forks",
    ],
    scope:
      "Elkton discharge and local air describe the middle mainstem only. Tidewater and both forks need separate checks.",
    basis:
      "The mainstem is a migration route toward both forks. End at River Forks and exclude tributary counts.",
  },
  {
    id: "north_umpqua",
    foundation: "north_umpqua_fall_coho",
    source: southwest,
    dates: ["12-15", "01-15", "02-10", "03-01", "03-15", "03-24", "03-31"],
    maximum: 6,
    reaches: [
      "north_umpqua_lower_winchester",
      "north_umpqua_middle_rock_creek",
    ],
    scope:
      "Winchester discharge and measured water temperature represent the lower reach only. Idleyld is excluded.",
    basis:
      "Winter passage above River Forks follows mainstem entry. Limit this report to the lower and middle corridor outside closures and exclude the upper fly water.",
  },
] as const;
export const WINTER_RESEARCH_HOLDS = {
  green:
    "Green/Duwamish has winter steelhead. December 31 game-fish endpoints and closed reaches prevent a full winter corridor. Verify a targetable return and emergency orders before adding dates.",
  puyallup:
    "Winter steelhead occur in the basin. The configured corridor ends at Carbon River. The upstream January provision cannot be applied downstream.",
};

function base(id: string) {
  const d = [
    ...NEW_YORK_CONFIGURATION_DOCUMENTS,
    ...MIDWEST_DRAFT_CONFIGURATION_DOCUMENTS,
    ...FALL_2026_DRAFT_CONFIGURATION_DOCUMENTS,
    ...WASHINGTON_DRAFT_CONFIGURATION_DOCUMENTS,
    ...UMPQUA_CONFIGURATION_DOCUMENTS,
  ].find((d) => d.river.riverId === id);
  if (!d) throw new Error("Unknown river " + id);
  return { ...d, runs: withSeasonalZonePlans(d.runs) };
}
function winterDocument(
  d: RiverRunConfigurationDocument,
  run: AuditedRiverRunProfile,
  biology: SpeciesBiologyProfile,
): RiverRunConfigurationDocument {
  // Preserve published Clackamas salmon thresholds. Its original shared
  // metadata described a wider thermal range than the live run used.
  const profiles = d.biologyProfiles.map((profile) => {
    if (run.riverId !== "clackamas") return profile;
    const push = d.runs.find((r) =>
      r.biologyProfileId === profile.biologyProfileId
    )?.push;
    if (!push) return profile;
    const { suitabilityLabel: _label, ...adultMigrationTemperature } =
      push.temperature;
    return { ...profile, adultMigrationTemperature };
  });
  // Oswego has disabled temperature triggers. Align its unused ranges with
  // shared biology without changing hydraulic thresholds or enabling them.
  const runs = d.runs.map((r) => {
    if (!r.push || r.riverId !== "oswego") return r;
    const profile = d.biologyProfiles.find((b) =>
      b.biologyProfileId === r.biologyProfileId
    )!;
    return {
      ...r,
      push: {
        ...r.push,
        temperature: {
          suitabilityLabel: r.push.temperature.suitabilityLabel,
          ...profile.adultMigrationTemperature,
        },
      },
    };
  });
  return {
    ...d,
    configVersion: "2026-12-25-" + run.riverId + "-winter-v1",
    movementEngineVersion: d.movementEngineVersion + "+" +
      getMovementEngineDefinition(run.movementEngineId).version,
    biologyProfiles: [...profiles, biology],
    runs: [...runs, run],
  };
}
function releaseAudit(runId: string) {
  return {
    isEnabled: true,
    auditVersion: runId + "-release-v1",
    notes:
      "Winter steelhead. Five seasons replayed, source and reach boundaries verified. Conditional activity only.",
  };
}
function next(date: string, offset = 1) {
  return addDays(date, offset).slice(5);
}
function retained([id, preferred, scopeCopy]: typeof ny[number]) {
  const d = base(id);
  const fall = d.runs.find((r) => r.runId === id + "_fall_steelhead")!;
  const window = resolveActiveRunWindow(fall, "2026-12-25");
  const startFraction = scoreFishInRiver(fall, window.endDate).curveFraction;
  const activation = next(window.endDate);
  const late = id === "oswego";
  const sourceNotes = nySource + " " + scopeCopy;
  const coreStart = late ? "01-20" : "01-08";
  // Some legacy migration curves extend past their final report date.
  // Sample their tail without reactivating the fall report.
  function retainedAt(monthDay: string) {
    const localDate = "2027-" + monthDay;
    return Math.min(
      startFraction,
      historicalPresenceFraction({
        startDate: window.startDate,
        localDate,
        lateEndDate: "2027-02-28",
        historicalPresence: fall.historicalPresence,
      }),
    );
  }
  const winter = buildMichiganWinterSteelheadProfile({
    fall,
    activation,
    transitionEnd: late ? "01-19" : "01-07",
    coreStart,
    springApproachStart: "02-15",
    startFraction,
    coreFraction: retainedAt(coreStart),
    springApproachFraction: retainedAt("02-15"),
    endFraction: retainedAt("02-28"),
    inputReach: { ...fall.activity!.inputReach!, notes: scopeCopy },
    activityMode: late ? "flow_air_proxy" : "weather_air_proxy",
    preferredStartReachIds: [preferred],
    scopeCopy,
    sourceNotes,
    auditPhase: "pass1",
  });
  winter.runWindow.preRunStart = "12-21";
  winter.researchNotes =
    "New York winter holding. The last active fall fraction connects to the existing late tail and levels out through February 28.";
  const anchors = fall.historicalPresence.anchors;
  const offset = daysBetween(window.startDate, window.endDate);
  const handoff: AuditedRiverRunProfile = {
    ...fall,
    publicAudit: {
      ...fall.publicAudit,
      auditVersion: fall.runId + "-winter-handoff-v1",
    },
    handoff: {
      type: "winter_holding",
      start: activation,
      destinationRunType: "holding",
      retainedPresenceFraction: startFraction,
    },
    historicalPresence: {
      ...fall.historicalPresence,
      anchors: [...anchors.filter((a) => a.dayOffsetFromStart < offset), {
        dayOffsetFromStart: offset,
        fractionOfMaximum: startFraction,
      }],
    },
  };
  return winterDocument(
    { ...d, runs: d.runs.map((r) => r === fall ? handoff : r) },
    { ...winter, publicAudit: releaseAudit(winter.runId) },
    holding,
  );
}
function returning(e: typeof entries[number]) {
  const d = base(e.id),
    foundation = d.runs.find((r) => r.runId === e.foundation)!;
  const [start, beginningEnd, peakStart, peak, peakEnd, taperingEnd, end] =
    e.dates;
  const runWindow = {
    preRunStart: next("2026-" + start, -14),
    stagingStart: next("2026-" + start, -7),
    start,
    beginningEnd,
    buildingEstablishedStart: next("2026-" + beginningEnd),
    peakStart,
    peak,
    peakEnd,
    taperingEnd,
    end,
    lateEnd: next("2027-" + end),
    postRunLateCopyEnd: next("2027-" + end, 7),
  };
  const w = resolveActiveRunWindow({ runWindow }, "2027-02-01");
  const measured = e.id === "clackamas" || e.id === "north_umpqua";
  const inputReach = { ...foundation.activity!.inputReach!, notes: e.scope };
  if (e.id === "cowlitz") {
    inputReach.reachIds = ["cowlitz_lower"];
    inputReach.hydraulicSourceIds = ["cowlitz_castle_rock_usgs"];
  }
  const activity = winterActivity({
    fall: foundation,
    inputReach,
    activityMode: measured ? "measured_water" : "flow_air_proxy",
    scopeCopy: e.scope,
  });
  activity.winterEntry = true;
  if (measured) {
    activity.version = e.id + "-winter-steelhead-activity-v2";
    activity.evidenceNotes +=
      " Measured winter entry scales the upper score from 100 at the ideal high edge to 69 at the high fishable edge and 19 at blowout. These are conservative modeling thresholds.";
  }
  const biology: SpeciesBiologyProfile = {
    ...holding,
    biologyProfileId: d.river.region + "_steelhead_winter_entry_v1",
    region: d.river.region,
    movementEngineId: "winter_entry",
    migrationPurpose: "spawning",
    evidenceNotes: e.basis +
      " Thermal values are conditional response defaults only. No live migration thresholds are applied.",
    sourceNotes: e.source,
  };
  const unavailable = {
    status: "unavailable",
    reason: "no_accepted_activity_calibration",
    notes:
      "Winter movement thresholds have no independent calibration. Calendar only.",
  } as const;
  const [lower, ...inland] = e.reaches;
  const run: AuditedRiverRunProfile = {
    runId: e.id + "_winter_steelhead",
    riverId: e.id,
    biologyProfileId: biology.biologyProfileId,
    displayName: "Winter Steelhead",
    species: "steelhead",
    season: "winter",
    runType: "winter_run",
    movementEngineId: "winter_entry",
    runStageCopyStrategy: "onboarding_corridor",
    primitiveCapabilities: {
      migrationStage: { status: "available" },
      fishInRiver: { status: "available" },
      activity: { status: "available" },
      fishability: { status: "available" },
      migrationTiming: unavailable,
      push: unavailable,
    },
    seasonalZoneReachIds: [...e.reaches],
    seasonalZonePlan: {
      version: e.id + "-winter-zones-v1",
      earlyApproach: foundation.seasonalZonePlan?.earlyApproach,
      phases: {
        beginning: [lower],
        buildingEarly: [inland[0]],
        buildingEstablished: inland,
        buildingBroad: inland,
        peak: [...e.reaches],
        tapering: inland,
        ending: inland,
      },
      evidenceNotes: e.basis,
    },
    runWindow,
    historicalPresence: {
      maximum: e.maximum,
      distributionScope: "sectional",
      curveVersion: e.id + "-winter-return-v1",
      evidenceNotes: e.basis +
        " Relative seasonal estimate. No adult census.",
      sourceNotes: e.source,
      anchors: [
        w.startDate,
        w.beginningEndDate,
        w.peakStartDate,
        w.peakDate,
        w.peakEndDate,
        w.taperingEndDate,
        w.endDate,
      ].map((date, i) => ({
        dayOffsetFromStart: daysBetween(w.startDate, date),
        fractionOfMaximum: [.1, .3, .85, 1, .85, .55, .25][i],
      })),
    },
    activity,
    fishabilityBands: foundation.fishabilityBands,
    baselineCoverage: foundation.baselineCoverage,
    ...(measured ? { waterTemperature: foundation.waterTemperature } : {}),
    researchNotes: e.basis,
    sourceNotes: e.source,
    publicAudit: releaseAudit(e.id + "_winter_steelhead"),
  };
  return winterDocument(d, run, biology);
}
export const WINTER_PHASE_ONE = [...ny.map(retained), returning(entries[0])];
export const WINTER_PHASE_TWO = entries.slice(1).map(returning);
export const WINTER_PUBLIC_DOCUMENTS = [
  ...WINTER_PHASE_ONE,
  ...WINTER_PHASE_TWO,
];
export const WINTER_PUBLIC_RUNS = WINTER_PUBLIC_DOCUMENTS.map((d) =>
  d.runs.at(-1)!
);
