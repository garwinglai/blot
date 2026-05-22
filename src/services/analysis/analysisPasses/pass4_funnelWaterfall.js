/**
 * Pass 4 — Funnel waterfall.
 *
 * Walks the impression → click → LP → ATC → checkout → purchase
 * cascade and flags large drop-offs. Doesn't diagnose WHY (that's
 * pass 5's job); just reports the conversion rate at each step + a
 * "where did most volume die" signal.
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass4_funnel_waterfall";

// Industry-typical baseline conversion rates per step. Used to flag
// "this step is way below typical" — finer thresholds for each industry
// flow through funnelEstimator + the threshold cache.
const TYPICAL_RATES = {
  ctr: 0.012,           // impressions → link_clicks
  lp_view_rate: 0.85,   // link_clicks → landing_page_views
  atc_rate: 0.08,       // LP views → add_to_carts
  checkout_rate: 0.45,  // ATC → initiate_checkouts
  purchase_rate: 0.55,  // checkouts → purchases
};

const STEPS = [
  { id: "ctr", from: "impressions", to: "link_clicks", typical: TYPICAL_RATES.ctr },
  { id: "lp_view_rate", from: "link_clicks", to: "landing_page_views", typical: TYPICAL_RATES.lp_view_rate },
  { id: "atc_rate", from: "landing_page_views", to: "add_to_carts", typical: TYPICAL_RATES.atc_rate },
  { id: "checkout_rate", from: "add_to_carts", to: "initiate_checkouts", typical: TYPICAL_RATES.checkout_rate },
  { id: "purchase_rate", from: "initiate_checkouts", to: "purchases", typical: TYPICAL_RATES.purchase_rate },
];

export async function pass4({ snapshot }) {
  const funnel = snapshot?.funnel;
  if (!funnel) {
    return makePassResult({ pass_name: PASS_NAME, status: "healthy" });
  }

  const findings = [];
  const rates = {};
  const drops = [];

  for (const step of STEPS) {
    const from = funnel[step.from] || 0;
    const to = funnel[step.to] || 0;
    const rate = from > 0 ? to / from : null;
    rates[step.id] = rate;

    if (rate == null || from < 100) {
      // Not enough volume to assess this step
      continue;
    }
    const shortfall = step.typical > 0 ? 1 - rate / step.typical : 0;
    drops.push({ step: step.id, rate, typical: step.typical, shortfall });
    if (shortfall > 0.5) {
      findings.push({
        severity: "warning",
        detail: `${step.id.replace(/_/g, " ")} ${(rate * 100).toFixed(2)}% — ~${Math.round(shortfall * 100)}% below industry typical (${(step.typical * 100).toFixed(0)}%).`,
        evidence: { step: step.id, rate, typical: step.typical },
      });
    } else if (shortfall > 0.25) {
      findings.push({
        severity: "watch",
        detail: `${step.id.replace(/_/g, " ")} ${(rate * 100).toFixed(2)}% — running ${Math.round(shortfall * 100)}% below typical.`,
        evidence: { step: step.id, rate, typical: step.typical },
      });
    }
  }

  // Identify the biggest leak step (largest shortfall) so pass 5 has
  // a focused target to diagnose. Tied via metric_paths so guardrails
  // can verify the citation.
  drops.sort((a, b) => b.shortfall - a.shortfall);
  const worstLeak = drops[0] || null;

  const result = makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
    metric_paths: [
      "funnel.impressions",
      "funnel.link_clicks",
      "funnel.landing_page_views",
      "funnel.add_to_carts",
      "funnel.initiate_checkouts",
      "funnel.purchases",
    ],
  });
  // Attach _worst_leak after the envelope — makePassResult only carries
  // canonical keys. Pass 5 + Pass 8 read this when present.
  if (worstLeak) result._worst_leak = worstLeak.step;
  return result;
}

// Exported for tests
export const __test__ = { TYPICAL_RATES, STEPS };
