/**
 * Per-ad-set launch readiness: does every ad set have at least one COMPLETE ad?
 *
 * The loose gate (ad_sets.length > 0) lets a manually-added ad set reach launch
 * with no ads — Meta rejects an empty ad set, and a half-covered plan would ship
 * with a set that silently spends nothing. This buckets the cohort creatives onto
 * their ad set via getCreativeAdSetIndex (the Step 0 linkage) and reports which
 * sets are still uncovered, named the way the user sees them (naming module).
 *
 * Pure — no IO.
 */

import { getAdSets, getCreativeAdSetIndex, adSetInheritsCreativePool } from "./adSetAccessors";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { buildAdSetName } from "./naming";

/**
 * @returns {{ total, coveredCount, allCovered, uncovered: Array<{ index, name, adCount }> }}
 * With no ad sets, allCovered is false — there's nothing launchable yet.
 */
export function getAdSetCoverage(planData, creatives) {
  const adSets = getAdSets(planData);
  const list = Array.isArray(creatives) ? creatives : [];
  if (adSets.length === 0) {
    return { total: 0, coveredCount: 0, allCovered: false, uncovered: [] };
  }

  const completeByIndex = new Map();
  const totalByIndex = new Map();
  for (const c of list) {
    const idx = getCreativeAdSetIndex(c, planData);
    totalByIndex.set(idx, (totalByIndex.get(idx) || 0) + 1);
    if (deriveStatus(c) === "complete") {
      completeByIndex.set(idx, (completeByIndex.get(idx) || 0) + 1);
    }
  }

  const uncovered = [];
  adSets.forEach((adSet, index) => {
    if ((completeByIndex.get(index) || 0) >= 1) return; // has its own ads
    if (adSetInheritsCreativePool(adSet)) return; // retention reuses the pool
    uncovered.push({
      index,
      name: buildAdSetName(adSet, { planData }),
      adCount: totalByIndex.get(index) || 0,
    });
  });

  return {
    total: adSets.length,
    coveredCount: adSets.length - uncovered.length,
    allCovered: uncovered.length === 0,
    uncovered,
  };
}
