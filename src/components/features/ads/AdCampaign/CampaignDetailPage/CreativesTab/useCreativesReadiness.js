"use client";

/**
 * Compute whether every ad set has at least one assigned image. Used by
 * WizardFooter to gate the "Continue → Push to Meta" transition.
 *
 * Returns:
 *   ready:      every ad set has ≥1 generated_ad assigned
 *   missing:    list of ad-set names that still need an image
 *   countByAdSet: { [ad_set_id_local]: number-of-assigned-ads }
 */
export default function useCreativesReadiness({ adSets, generatedAds }) {
  const countByAdSet = {};
  for (const set of adSets || []) {
    const local = set.ad_set_id_local || `local_${set.role || "default"}`;
    countByAdSet[local] = 0;
  }
  for (const ad of generatedAds || []) {
    const local = ad.metadata?.ad_set_id_local;
    if (local && countByAdSet[local] !== undefined) {
      countByAdSet[local] += 1;
    }
  }
  const missing = (adSets || [])
    .filter((set) => {
      const local = set.ad_set_id_local || `local_${set.role || "default"}`;
      return (countByAdSet[local] || 0) === 0;
    })
    .map((set) => set.name || set.role || set.ad_set_id_local);

  const ready = (adSets?.length || 0) > 0 && missing.length === 0;
  return { ready, missing, countByAdSet };
}
