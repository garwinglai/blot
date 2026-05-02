/**
 * Signal 4: Funnel Health — CTR + CVR vs industry-specific benchmarks.
 * Flag if metric < 50% of industry benchmark.
 * Mid-funnel (ATC, checkout) uses self-comparison — no absolute thresholds.
 */

import { lookupFunnelBenchmarks, isBelowBenchmark } from "@/playbooks/funnelBenchmarkPlaybook";

export function scoreFunnel(funnelData, industryLabel) {
  if (!funnelData || funnelData.length === 0) {
    return { signal: "funnel", status: "insufficient_data", bottleneckStep: null, details: [] };
  }

  // Aggregate funnel data across all ads
  const totals = funnelData.reduce((acc, row) => {
    acc.impressions += row.impressions || 0;
    acc.linkClicks += row.link_clicks || 0;
    acc.lpv += row.landing_page_views || 0;
    acc.atc += row.add_to_carts || 0;
    acc.checkouts += row.initiate_checkouts || 0;
    acc.purchases += row.purchases || 0;
    return acc;
  }, { impressions: 0, linkClicks: 0, lpv: 0, atc: 0, checkouts: 0, purchases: 0 });

  if (totals.impressions === 0) {
    return { signal: "funnel", status: "insufficient_data", bottleneckStep: null, details: [] };
  }

  const actualCTR = (totals.linkClicks / totals.impressions) * 100;
  const actualCVR = totals.impressions > 0 ? (totals.purchases / totals.impressions) * 100 : 0;

  const benchmarks = lookupFunnelBenchmarks(industryLabel);
  const details = [];
  let bottleneckStep = null;

  // Check CTR vs industry. v2 schema: ctr_outbound_pct.median /
  // cvr_purchase_per_click_pct.median per playbooks/funnelBenchmarkPlaybook.js (2026-05-01).
  if (benchmarks) {
    const ctrBenchmark = benchmarks.ctr_outbound_pct?.median ?? null;
    const cvrBenchmark = benchmarks.cvr_purchase_per_click_pct?.median ?? null;

    const ctrCheck = { step: "ctr", actual: actualCTR, benchmark: ctrBenchmark };
    ctrCheck.belowThreshold = isBelowBenchmark(actualCTR, ctrBenchmark);
    details.push(ctrCheck);
    if (ctrCheck.belowThreshold && !bottleneckStep) bottleneckStep = "ctr";

    const cvrCheck = { step: "purchase_rate", actual: actualCVR, benchmark: cvrBenchmark };
    cvrCheck.belowThreshold = isBelowBenchmark(actualCVR, cvrBenchmark);
    details.push(cvrCheck);
    if (cvrCheck.belowThreshold && !bottleneckStep) bottleneckStep = "purchase_rate";
  }

  // Mid-funnel: identify steepest drop-off (self-comparison)
  const steps = [
    { step: "lpv", from: totals.linkClicks, to: totals.lpv },
    { step: "atc", from: totals.lpv, to: totals.atc },
    { step: "checkout", from: totals.atc, to: totals.checkouts },
    { step: "purchase", from: totals.checkouts, to: totals.purchases },
  ];

  for (const s of steps) {
    if (s.from > 0) {
      const rate = (s.to / s.from) * 100;
      details.push({ step: s.step, actual: rate, benchmark: null, dropOff: 100 - rate });
    }
  }

  const status = bottleneckStep ? "bottleneck" : "healthy";
  return { signal: "funnel", status, bottleneckStep, details };
}
