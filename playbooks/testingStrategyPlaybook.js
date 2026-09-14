/**
 * Testing strategy playbook — Advantage+-first.
 *
 * Every campaign uses Meta's Advantage+ shape. Structural decisions (ad set
 * count, budget split, ads per ad set) live in the plan builders under
 * src/lib/ads/plan/.
 *
 * Sources:
 * - Meta: Advantage+ Sales / Leads / App campaign products
 *   https://www.facebook.com/business/ads/meta-advantage-plus/*
 * - Meta: Learning phase (50 events / 7 days to exit)
 *   https://www.facebook.com/business/help/112167992830700
 * - Andromeda creative diversity requirement: 10-20+ distinct concepts per
 *   campaign, fresh creative every 7-14 days
 */

/** The canonical structure every campaign is built to. */
export const CAMPAIGN_STRUCTURE = Object.freeze({
  ADVANTAGE_PLUS: "ADVANTAGE_PLUS",
});

/**
 * Advantage+-first recommendation.
 *
 * detectCascadedChanges reads { structure, reasoning } to decide if a plan edit
 * changes the structure type. Structure type is always ADVANTAGE_PLUS.
 * Structural nuance (ad set count, etc.) lives inside plan_data.
 *
 * @param {Object} _params — inputs ignored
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

