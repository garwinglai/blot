"use client";

import { mutate as globalMutate } from "swr";

/**
 * The SWR key every campaign list reads, and the one call that refreshes it.
 *
 * ⚠️ THE LIST DOES NOT REFETCH ITSELF. The Campaigns panel keeps its list
 * mounted behind the detail view so coming back is instant — which also means
 * there is no remount for SWR to revalidate on. A campaign created while the
 * panel was open is therefore invisible until something calls this: the owner
 * starts a draft, works on it, hits Back, and finds an empty Drafts tab holding
 * a campaign that was saved the whole time.
 *
 * So every path that CREATES a campaign calls refreshCampaignsList() — the
 * manual flow when its POST returns, and the chat when Blot's plan_document
 * lands. Edits already refresh through usePlan / PlanBriefV5, which key on the
 * same constant.
 */
export const CAMPAIGNS_LIST_KEY = "campaigns-list";

export function refreshCampaignsList() {
  return globalMutate(CAMPAIGNS_LIST_KEY);
}
