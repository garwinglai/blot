/**
 * Build restraint[] and ownership for v5 plan_data.
 *
 * Master doc Section 15 ownership defaults are verbatim and binding for
 * every v5 plan.
 *
 * Master doc Section 8 + Section 9: restraint[] is where Blot honestly
 * surfaces what it is NOT doing and why. v1 always surfaces:
 *   - Lookalike experimentation deferred to v1.1 (Section 9, locked).
 *   - Option B parallel ad-set angle testing not unlocked when daily budget
 *     < 3× learning floor (Section 8).
 */

// Source: master doc Section 15 ownership defaults (verbatim) | confidence: HIGH
const OWNERSHIP_DEFAULTS = Object.freeze({
  blot_recommends_proactively: [
    "budget_scale_within_20pct",
    "add_creative_to_existing_adset",
    "pause_underperforming_ad",
    "regenerate_plan_on_input_drift",
  ],
  user_initiates_only: [
    "change_offer",
    "edit_audience",
    "change_landing_page",
    "raise_price",
    "raise_margin",
    "budget_change_over_20pct",
  ],
});

export function buildOwnership() {
  return {
    blot_recommends_proactively: [...OWNERSHIP_DEFAULTS.blot_recommends_proactively],
    user_initiates_only: [...OWNERSHIP_DEFAULTS.user_initiates_only],
  };
}

export function buildRestraint({ dailyBudgetCents = 0, learningFloorCents = 0 } = {}) {
  const items = [];
  // Source: master doc Section 9 lookalike deferral | confidence: HIGH
  items.push({
    not_doing: "lookalike_audience_experimentation",
    reason: "",
    revisit_at: { phase: "v1.1" },
  });
  // Source: master doc Section 8 Option B unlock threshold | confidence: HIGH
  if (dailyBudgetCents < 3 * learningFloorCents) {
    items.push({
      not_doing: "option_b_parallel_adset_angle_testing",
      reason: "",
      revisit_at: { daily_budget_cents: 3 * learningFloorCents },
    });
  }
  return items;
}
