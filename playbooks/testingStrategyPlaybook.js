/**
 * Testing strategy playbook — 2026 Advantage+-first version.
 *
 * BEFORE: branched between DCO ($<100/day) / ABO+CBO ($100-300/day) /
 * ABO_CBO_LARGE ($300+/day) / ASC — a pre-2024 decision tree.
 *
 * AFTER: every campaign uses Meta's Advantage+ Conversion shape. Structural
 * decisions (ad set count, budget split, ads per ad set) moved into Phase 4
 * (src/lib/ads/plan/*) with deterministic math. This file preserves the
 * exports callers still rely on (graduation criteria, testing-reserve rules,
 * fixed-creative override, recommendCampaignStructure shim) so nothing
 * breaks during the transition.
 *
 * Sources for 2026 decisions:
 * - Meta: Advantage+ Sales / Leads / App campaign products
 *   https://www.facebook.com/business/ads/meta-advantage-plus/*
 * - Meta: Learning phase (50 events / 7 days to exit)
 *   https://www.facebook.com/business/help/112167992830700
 * - Andromeda creative diversity requirement: 10-20+ distinct concepts per
 *   campaign, fresh creative every 7-14 days
 */

/**
 * The canonical structure in 2026 — Phase 4 builds all campaigns to this
 * shape. Exposed as a constant so callers can reference it by name.
 */
export const CAMPAIGN_STRUCTURE = Object.freeze({
  ADVANTAGE_PLUS: "ADVANTAGE_PLUS",
});

/**
 * Advantage+-first recommendation.
 *
 * Kept for backward compat with detectCascadedChanges, which reads
 * { structure, reasoning } to decide if a plan edit changes the
 * structure type. With the 2026 model, structure type is always
 * ADVANTAGE_PLUS — structural nuance (ad set count, etc.) lives inside
 * plan_data, not as a separate "structure type."
 *
 * @param {Object} _params — signature preserved for back-compat; inputs ignored
 * @returns {{ structure: "ADVANTAGE_PLUS", reasoning: string, creativeSpec: Object }}
 */
export function recommendCampaignStructure(_params = {}) {
  return {
    structure: CAMPAIGN_STRUCTURE.ADVANTAGE_PLUS,
    reasoning:
      "Meta's 2026 Advantage+ campaign — the default path for Sales, Leads, and App objectives. Ad set count and budget decisions are made per-plan by Phase 4's deterministic builders.",
    creativeSpec: { format: "advantage_plus", note: "Creative count decided per-ad-set in Phase 4." },
  };
}

