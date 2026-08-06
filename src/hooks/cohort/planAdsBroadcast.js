"use client";

import { mutate as globalMutate } from "swr";
import { campaignPlanKey, planCacheId } from "@/hooks/campaign/campaignPlanKey";

/**
 * Fan an /api/plans/:id/ads response out to every cache that shows it.
 *
 * Adding or removing an ad touches three things at once — the cohort draft
 * (the boxes), the plan (its ad count), and the chat's edit ledger — and each
 * is read through a different key. Writing them from one place is what keeps
 * the Ads page, the brief, and the ledger card from disagreeing after a click.
 *
 * @param {string} planId
 * @param {{draft?: Object, plan?: Object, edit_ledger?: Object}} data
 * @param {{includeDraft?: boolean}} [opts] — pass includeDraft:false when the
 *   caller already wrote the draft through its own mutation (useCohortDraft
 *   does). A second plain cache write there would re-open the stale-poll race
 *   that mutation ordering just closed.
 */
export function broadcastPlanAdsUpdate(planId, data, { includeDraft = true } = {}) {
  if (!planId || !data) return;

  if (includeDraft && data.draft) {
    globalMutate(["cohort-draft", planId], { draft: data.draft }, { revalidate: false });
  }
  if (data.plan) {
    // usePlan keys on the raw route; useCampaignPlan keys on the campaign.
    globalMutate(`/api/plans/${planId}`, data.plan, { revalidate: false });
    const briefKey = campaignPlanKey(planCacheId({ plan: data.plan }));
    if (briefKey) globalMutate(briefKey, { plan: data.plan }, { revalidate: false });
  }
  if (data.edit_ledger && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("blot:ledger-updated", { detail: { ledger: data.edit_ledger } }),
    );
  }
}
