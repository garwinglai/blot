/**
 * Scoring orchestrator — pure function, no DB calls.
 * Receives data from fetchCampaignData, returns complete health score.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { scoreBreakEven } from "./scoreBreakEven";
import { scoreBenchmark } from "./scoreBenchmark";
import { scoreTrajectory } from "./scoreTrajectory";
import { scoreFunnel } from "./scoreFunnel";
import { scoreSegment } from "./scoreSegment";
import { scoreCreative } from "./scoreCreative";
import { computeCompositeHealth } from "./computeHealth";

/**
 * @param {object} data - From fetchCampaignData: { coreMetrics, breakdowns, funnelData }
 * @param {object} profileData - { breakEvenROAS, breakEvenCPA, nicheCategory }
 * @returns {object} Full health score with all 6 signals + composite
 */
export function computeHealthScore(data, profileData) {
  const { coreMetrics, breakdowns, funnelData } = data;
  const campaignRows = coreMetrics.filter((r) => r.entity_type === "campaign");
  const adRows = coreMetrics.filter((r) => r.entity_type === "ad");

  // Aggregate campaign-level metrics
  const totalSpend = campaignRows.reduce((s, r) => s + (r.spend_cents || 0), 0);
  const totalConvValue = campaignRows.reduce((s, r) => s + (r.conversion_value_cents || 0), 0);
  const actualROAS = totalSpend > 0 ? totalConvValue / totalSpend : 0;

  // Average metrics for benchmark comparison
  const avgCTR = avgField(campaignRows, "ctr");
  const avgCPC = avgField(campaignRows, "cpc_cents");
  const avgRoas = actualROAS;
  const totalConversions = campaignRows.reduce((s, r) => s + (r.conversions || 0), 0);
  const avgCPACents = totalConversions > 0 ? Math.round(totalSpend / totalConversions) : 0;

  // Industry benchmarks
  const industryBench = lookupIndustryBenchmarks(profileData.nicheCategory);

  // Run all 6 signals
  const breakEven = scoreBreakEven(actualROAS, profileData.breakEvenROAS);
  const benchmark = scoreBenchmark(
    { ctr: avgCTR, cpcCents: avgCPC, roas: avgRoas },
    industryBench
  );
  const trajectory = scoreTrajectory(campaignRows);
  const funnel = scoreFunnel(funnelData, profileData.nicheCategory);
  const segment = scoreSegment(breakdowns, avgCPACents, profileData.breakEvenCPA);
  const creative = scoreCreative(adRows);

  const compositeHealth = computeCompositeHealth({
    breakEven, benchmark, trajectory, funnel, segment, creative,
  });

  return {
    breakEven,
    benchmark,
    trajectory,
    funnel,
    segment,
    creative,
    compositeHealth,
  };
}
