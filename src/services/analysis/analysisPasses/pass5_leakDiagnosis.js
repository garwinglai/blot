/**
 * Pass 5 — Leak diagnosis.
 *
 * Takes the worst funnel step from pass 4 and proposes a likely
 * root cause. Stays deterministic — the LLM analyst later synthesizes
 * which root cause to act on, but this pass narrows the search space.
 *
 * Mapping (rough):
 *   ctr (impression → click)         → creative/hook/offer issue
 *   lp_view_rate (click → LP)        → page speed / landing redirect
 *   atc_rate (LP → ATC)              → product fit, price visibility, social proof
 *   checkout_rate (ATC → checkout)   → checkout friction, shipping cost surprise
 *   purchase_rate (checkout → purch) → payment failure, trust issue
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass5_leak_diagnosis";

const ROOT_CAUSE_BY_STEP = {
  ctr: "Creative isn't earning the click. Top-of-funnel hook or offer hypothesis is off — review primary text + first 3 seconds of video.",
  lp_view_rate: "Click-to-LP gap is unusual. Likely landing page speed / redirect chain dropping users — most users abandon if LP takes >3s.",
  atc_rate: "LP traffic isn't converting to add-to-carts. Could be product-page fit, missing social proof, surprising price, or unclear value prop.",
  checkout_rate: "Carts aren't initiating checkout. Likely shipping cost reveal, checkout friction, or account-create requirement.",
  purchase_rate: "Checkouts aren't completing. Payment failure, trust signal, or surprise cost at the very last step.",
};

export async function pass5({ snapshot, pass4Result }) {
  const worstLeak = pass4Result?._worst_leak;
  if (!worstLeak) {
    return makePassResult({ pass_name: PASS_NAME, status: "healthy" });
  }

  const rootCause = ROOT_CAUSE_BY_STEP[worstLeak] || null;
  if (!rootCause) {
    return makePassResult({ pass_name: PASS_NAME, status: "healthy" });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: "flagged",
    findings: [
      {
        severity: "watch",
        detail: rootCause,
        evidence: { leak_step: worstLeak },
      },
    ],
    halt_downstream: false,
    metric_paths: [`funnel.${worstLeak}`],
  });
}

// Exported for tests
export const __test__ = { ROOT_CAUSE_BY_STEP };
