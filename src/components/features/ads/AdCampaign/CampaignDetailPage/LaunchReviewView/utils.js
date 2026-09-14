import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

// Mirrors the post-launch panel in the builder's footer — same campaigns/ad-sets/ads
// counts so the user sees pre-flight numbers that match the launched panel.
export function countLaunchStructure(planData, generatedAds = []) {
  const campaigns = getCampaignsFromPlan(planData);
  const campaignsCount = campaigns.length || 0;
  let adSetsCount = 0;
  for (const c of campaigns) adSetsCount += (c.ad_sets?.length || 0);
  const adsCount = (generatedAds || []).filter((a) => a?.status !== "failed").length;
  return { campaignsCount, adSetsCount, adsCount };
}

