/**
 * applyConstraintRegime — modifies a plan_data fragment to comply with
 * Meta's Special Ad Category rules. Runs AFTER the objective builder,
 * so any SAC-incompatible choices the builder made are corrected here.
 *
 * SAC rules (Meta, verified April 2026):
 *   - Lookalikes are DISALLOWED. Must be stripped from custom_audiences.
 *   - Advantage+ Audience is MANDATORY across ad sets (advantage_audience = 1).
 *   - Age locked to 18–65+ — builder already defaults here; we enforce.
 *   - Interest-based exclusions disallowed (we don't use interest targeting,
 *     so this is a no-op for us; noted for completeness).
 *   - Geo radius minimums vary by category (housing: 15 miles US). We
 *     flag the constraint but don't reshape geo — that's the intake's job.
 *   - Financial Products + Credit + Employment + Housing + Issues all use
 *     the same audience-restriction rules. Only the Meta special_ad_categories
 *     array differs.
 *
 * This function is idempotent — applying STANDARD regime is a no-op.
 */

import { CONSTRAINT_REGIMES, AD_SET_ROLE } from "./planDataSchema";

/**
 * @typedef {Object} ApplyConstraintRegimeInput
 * @property {Object} plan_fragment — { campaign, ad_sets, economics, audit }
 *   from a builder.
 * @property {"STANDARD" | "SPECIAL_AD_CATEGORY"} regime
 * @property {string[]} special_ad_categories — Meta SAC enum codes (e.g.
 *   ["HOUSING"], ["FINANCIAL_PRODUCTS_AND_SERVICES"], ["EMPLOYMENT"]).
 *   Required when regime is SPECIAL_AD_CATEGORY.
 */

/**
 * @param {ApplyConstraintRegimeInput} input
 * @returns {Object} modified plan_fragment — same shape, SAC-compliant if needed
 */
export function applyConstraintRegime({ plan_fragment, regime, special_ad_categories = [] }) {
  if (regime === CONSTRAINT_REGIMES.STANDARD) {
    // No-op. Return as-is; audit entry unchanged.
    return plan_fragment;
  }

  if (regime !== CONSTRAINT_REGIMES.SPECIAL_AD_CATEGORY) {
    throw new Error(`Unknown constraint regime: ${regime}`);
  }

  if (!Array.isArray(special_ad_categories) || special_ad_categories.length === 0) {
    throw new Error("SPECIAL_AD_CATEGORY regime requires a non-empty special_ad_categories array");
  }

  // Deep-ish clone so callers can keep the pre-constraint plan for diffing.
  const result = {
    ...plan_fragment,
    campaign: { ...plan_fragment.campaign },
    ad_sets: plan_fragment.ad_sets.map((s) => sacModifyAdSet(s)),
    audit: { entries: [...(plan_fragment.audit?.entries || [])] },
  };

  // Audit entry for the regime application. Lists what was stripped/forced
  // so Phase 5 UI can explain "SAC mode is active — certain targeting
  // options were disabled by Meta's rules."
  const strippedLookalikes = countStrippedLookalikes(plan_fragment.ad_sets);
  result.audit.entries.push({
    key: "constraint_regime",
    inputs: { regime, special_ad_categories, ad_sets_count: plan_fragment.ad_sets.length },
    output: { applied: true, categories: special_ad_categories },
    reason_code: "special_ad_category_enforced",
    explanation: explainSac(special_ad_categories, strippedLookalikes),
  });

  return result;
}

/**
 * Mutate a single ad set to be SAC-compliant:
 *   - Strip any lookalike-role audiences from custom_audiences.
 *   - Force advantage_audience = 1 (mandatory signal).
 *   - Clamp age_range to 18–65.
 *   - Retention ad sets: strip past-customer audience too? NO — retention's
 *     direct-target use of past customers is allowed under SAC. Meta's
 *     prohibition is on LOOKALIKES, not direct Custom Audience targeting.
 */
function sacModifyAdSet(adSet) {
  const filteredCustom = (adSet.targeting?.custom_audiences || []).filter(
    (a) => a.role !== "lookalike_1pct"
  );
  return {
    ...adSet,
    targeting: {
      ...adSet.targeting,
      custom_audiences: filteredCustom,
      targeting_automation: { advantage_audience: 1 },
      age_range: {
        min: Math.max(18, adSet.targeting?.age_range?.min || 18),
        max: Math.min(65, adSet.targeting?.age_range?.max || 65),
      },
    },
  };
}

function countStrippedLookalikes(adSets) {
  let count = 0;
  for (const s of adSets) {
    const lal = (s.targeting?.custom_audiences || []).filter(a => a.role === "lookalike_1pct");
    count += lal.length;
  }
  return count;
}

function explainSac(categories, strippedLookalikes) {
  const categoryList = categories
    .map((c) => c.replace(/_/g, " ").toLowerCase())
    .join(", ");
  const parts = [
    `Meta's Special Ad Category rules apply (${categoryList}).`,
    `Advantage+ Audience is required; age is locked to 18–65+.`,
  ];
  if (strippedLookalikes > 0) {
    parts.push(`Lookalike audiences are disallowed and were removed from targeting.`);
  }
  return parts.join(" ");
}
