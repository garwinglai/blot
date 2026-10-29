"use client";

import useSWR from "swr";
import { campaignPlanKey } from "./campaignPlanKey";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Plan fetch failed (${r.status})`);
    return r.json();
  });

/**
 * useCampaignPlan(campaignId)
 *
 * Returns the plan row (or null) for a campaign, by its Blot UUID or Meta id.
 */
export function useCampaignPlan(metaCampaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    campaignPlanKey(metaCampaignId),
    fetcher,
    { revalidateOnFocus: false }
  );

  return { plan: data?.plan ?? null, isLoading, error, mutate };
}
