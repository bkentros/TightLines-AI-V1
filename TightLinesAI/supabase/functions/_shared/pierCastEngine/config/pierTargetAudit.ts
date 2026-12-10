import type { PierCastStructureRead } from "../../../../../lib/pierCastContracts.ts";
import type { PierCastCityId, PierCastSpeciesId } from "../types.ts";
import {
  getCentralLakeMichiganPierTargets,
  projectCentralLakeMichiganPierStructures,
} from "./centralLakeMichiganPierTargets.ts";
import { getFinalLakeMichiganPierTargets } from "./finalLakeMichiganPierTargets.ts";
import { addAuditedPierStructures as addLakeHuronStructures, getLakeHuronPierTargets } from "./lakeHuronPierTargets.ts";
import { getSouthernWisconsinPierTargets } from "./southernWisconsinPierTargets.ts";
import {
  getSoutheasternLakeMichiganPierTargets,
  projectSoutheasternLakeMichiganPierStructures,
} from "./southeasternLakeMichiganPierTargets.ts";
import {
  getWesternLakeMichiganPierTargets,
  projectWesternLakeMichiganPierStructures,
} from "./westernLakeMichiganPierTargets.ts";
import type { PierCastV3PairCalibration } from "./v3Calibration.ts";

export const PIER_CAST_TARGET_AUDIT = "great-lakes-piers-v2";

export type AuditedPierTarget = {
  speciesId: PierCastSpeciesId;
  tier: "primary" | "secondary";
  modes?: PierCastV3PairCalibration["modes"];
  closedWindows?: PierCastV3PairCalibration["closedWindows"];
  riverName?: string;
};

export function getAuditedPierTargets(
  cityId: string,
): readonly AuditedPierTarget[] | null {
  return getLakeHuronPierTargets(cityId) ??
    getSouthernWisconsinPierTargets(cityId) ??
    getWesternLakeMichiganPierTargets(cityId) ??
    getSoutheasternLakeMichiganPierTargets(cityId) ??
    getCentralLakeMichiganPierTargets(cityId) ??
    getFinalLakeMichiganPierTargets(cityId);
}

export function addAuditedPierStructures(
  cityId: string,
  structures: PierCastStructureRead[],
): PierCastStructureRead[] {
  const huron = addLakeHuronStructures(cityId, structures);
  const west = projectWesternLakeMichiganPierStructures(cityId, huron);
  const southeast = projectSoutheasternLakeMichiganPierStructures(cityId, west);
  return projectCentralLakeMichiganPierStructures(cityId, southeast);
}

export function getAuditedPierTarget(cityId: string, speciesId: PierCastSpeciesId) {
  return getAuditedPierTargets(cityId)?.find((target) => target.speciesId === speciesId);
}

export function getAuditedPierPair(
  cityId: string,
  speciesId: PierCastSpeciesId,
): PierCastV3PairCalibration | null {
  const target = getAuditedPierTarget(cityId, speciesId);
  if (!target?.modes) return null;
  return {
    pairKey: `${cityId}/${speciesId}`,
    cityId: cityId as PierCastCityId,
    speciesId,
    ratingEnabled: false,
    publicEnabled: false,
    promotionEligible: false,
    modes: target.modes,
    ...(target.closedWindows ? { closedWindows: target.closedWindows } : {}),
  };
}
