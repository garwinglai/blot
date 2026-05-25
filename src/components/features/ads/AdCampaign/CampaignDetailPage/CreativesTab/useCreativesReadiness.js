"use client";

import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Compute whether the cohort draft is ready for approve-creatives. Used by
 * WizardFooter to gate the "Approve creatives" button.
 *
 * Chat-driven editor model (Phase B6+): readiness is derived from
 * creative_cohort_drafts, not from generated_ads (which now only exist
 * post-bridge at approve-creatives time).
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
