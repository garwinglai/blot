"use client";

import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Compute whether the cohort draft is ready for approve-creatives. Used by
 * the builder's footer to gate the launch button.
 *
 * Readiness is derived from creative_cohort_drafts. generated_ads doesn't
 * exist until the push-time bridge, so it can't answer this.
 *
 * Returns:
 *   ready:           cohort has ≥1 creative AND every one is `complete`
 *   missing:         list of ad-index labels still needing work
 *   complete_count:  how many are done (for progress UI)
 *   total:           total drafted ads
 */
export default function useCreativesReadiness({ cohortCreatives }) {
  const creatives = Array.isArray(cohortCreatives) ? cohortCreatives : [];
  const statuses = creatives.map((c) => ({ ad_index: c.ad_index, status: deriveStatus(c) }));
  const incomplete = statuses.filter((s) => s.status !== "complete");
  const ready = creatives.length > 0 && incomplete.length === 0;
  const missing = incomplete.map((s) => `Ad ${(s.ad_index ?? 0) + 1}`);
  return {
    ready,
    missing,
    complete_count: statuses.length - incomplete.length,
    total: statuses.length,
  };
}
