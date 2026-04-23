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

import { TESTING_RULES, CONFIDENCE_TIERS } from "./testingMethodologyPlaybook";

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-23",
  nextReviewDue: "2026-07-23",
  sources: [
    { name: "Meta — Advantage+ Sales", url: "https://www.facebook.com/business/ads/meta-advantage-plus/sales", accessed: "2026-04-23" },
    { name: "Meta — Advantage+ Leads", url: "https://www.facebook.com/business/ads/meta-advantage-plus/leads", accessed: "2026-04-23" },
    { name: "Meta — Advantage+ App", url: "https://www.facebook.com/business/ads/meta-advantage-plus/app-campaigns", accessed: "2026-04-23" },
    { name: "Meta — Learning Phase", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-04-23" },
  ],
  valuesToVerify: [],
};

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

/**
 * Legacy overlay — when a user supplies pre-made fixed creatives. Under
 * Advantage+, Meta accepts up to 50 creative assets on a single ad set,
 * so fixed-creative doesn't change structure. This shim preserves the
 * legacy export signature and adjusts only the creative spec's `ads`
 * count if the user has very few assets.
 *
 * @param {number} fixedCreativeCount
 * @param {Object} baseRecommendation
 * @returns {Object}
 */
export function applyFixedCreativeOverride(fixedCreativeCount, baseRecommendation) {
  if (!fixedCreativeCount || fixedCreativeCount < 1) return baseRecommendation;
  return {
    ...baseRecommendation,
    creativeSpec: {
      ...(baseRecommendation.creativeSpec || {}),
      ads: fixedCreativeCount,
      note: `User provided ${fixedCreativeCount} fixed creative(s).`,
    },
  };
}

/**
 * Winner graduation criteria for post-launch creative analysis (Phase 9).
 * Unchanged from pre-Phase-4 — still valid for determining which ads won.
 *
 * @returns {{ significance: number, outperformancePct: number, minImpressions: number, minDays: number, confidenceTiers: Object }}
 */
export function getWinnerGraduationCriteria() {
  return {
    significance: 0.05,
    outperformancePct: 15,
    minImpressions: 500,
    minDays: 5,
    confidenceTiers: CONFIDENCE_TIERS,
  };
}

/**
 * Continuous-testing reserve — % of budget earmarked for testing new
 * creative even when the campaign is in scaling mode. Unchanged from
 * pre-Phase-4; refresh triggers still apply.
 *
 * 2026 note: Andromeda requires fresh creative every 7-14 days. Refresh
 * triggers below are the Blot heuristic for detecting fatigue.
 *
 * @returns {{ reserveBudgetPct: number, refreshTriggers: string[], note: string }}
 */
export function getContinuousTestingRules() {
  return {
    reserveBudgetPct: TESTING_RULES.BUDGET_SPLIT_PCT,
    refreshTriggers: [
      "Winner creative CTR declines >20% from peak",
      "Frequency exceeds fatigue threshold on winning ad set",
      "No new creative tested in 14+ days",
    ],
    note:
      "Even when scaling works, reserve budget for testing new creative. Meta's Andromeda algorithm requires fresh creative every 7-14 days to prevent delivery degradation.",
  };
}
