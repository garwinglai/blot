/**
 * Phase 4: Deterministic CreativePlan from draft + brandKit.
 * Uses playbook lookups to produce a strict plan for generateCreativeBatch.
 *
 * @typedef {Object} CreativePlan
 * @property {string} angle_id - Selected angle key (benefit, promo, etc.)
 * @property {string} angle_name - Human-readable angle name
 * @property {string[]} hook_patterns - Patterns to follow for hooks
 * @property {string[]} headline_formulas - Structural formulas for headlines
 * @property {string[]} ctas - CTA options (from CTA_BANK)
 * @property {{ hooks: number, headlines: number, ctas: number }} mix - Counts to generate
 * @property {string} awareness_level - Schwartz awareness level
 * @property {string} objective - Meta objective
 */

import { getBudgetTier } from "@/lib/ads/business/tiers";
import { ANGLE_TYPES } from "@/lib/ads/angleTypes";
import { inferAwarenessFromObjective } from "../../../../playbooks/creativePlaybooks";
import {
  getRecommendedAngles,
  getHookPatternsForAngle,
  getHeadlineFormulasForAngle,
  getCTAsForObjective,
  getCreativeMixByTier,
} from "../../../../playbooks/campaignStrategyPlaybooks";

/**
 * Deterministically pick best angle for draft + brandKit.
 * Uses objective → funnel → recommended angles; prefers benefit as baseline.
 *
 * Phase 4C: when opts.suggestedAngle is supplied (from prior product_learnings),
 * it wins as long as the angle exists in ANGLE_TYPES. We intentionally DO NOT
 * gate on candidates.includes() — the funnel-stage mapping is a prior, but
 * the user's actual product data is evidence. A benefit angle that historically
 * won at SALES objective for this product should override the theory that
 * says SALES is hot-funnel-only.
 */
function pickAngle(draft, brandKit, opts = {}) {
  const objective = draft.objective || "OUTCOME_LEADS";
  const candidates = getRecommendedAngles(objective);

  // Phase 4C override: historical winner for this product. Data > theory.
  if (opts.suggestedAngle && ANGLE_TYPES[opts.suggestedAngle]) {
    return opts.suggestedAngle;
  }

  // Prefer benefit for most cases; pick promo if brand hints at offers
  const angleText = (brandKit?.ad_guidance?.competitive_angle ?? "").toLowerCase();
  const hasPromoHint = angleText.includes("offer") || angleText.includes("discount");
  const hasSocialProof = angleText.includes("review") || angleText.includes("testimonial");

  if (hasPromoHint && candidates.includes("promo")) return "promo";
  if (hasSocialProof && candidates.includes("social_proof")) return "social_proof";
  return candidates.includes("benefit") ? "benefit" : candidates[0];
}

/**
 * Build a deterministic CreativePlan from draft and brandKit.
 * @param {Object} draft - Campaign draft { objective, campaign_name, ad_sets, budget_total_cents }
 * @param {Object|null} brandKit - BrandKit from buildBrandKit
 * @param {Object} [opts] - Optional overrides
 * @param {string} [opts.awarenessOverride] - Schwartz awareness level; when set, used instead of inferAwarenessFromObjective
 * @returns {CreativePlan}
 */
export function creativePlanFromPlaybook(draft, brandKit, opts = {}) {
  const objective = draft.objective || "OUTCOME_LEADS";
  const budgetCents = draft.budget_total_cents || 0;
  const tier = getBudgetTier(budgetCents);
  const angleId = pickAngle(draft, brandKit, { suggestedAngle: opts.suggestedAngle });
  const angleDef = ANGLE_TYPES[angleId] || ANGLE_TYPES.benefit;
  const awareness =
    opts.awarenessOverride ||
    inferAwarenessFromObjective(objective);

  return {
    angle_id: angleId,
    angle_name: angleDef.name,
    hook_patterns: getHookPatternsForAngle(angleId),
    headline_formulas: getHeadlineFormulasForAngle(angleId),
    ctas: getCTAsForObjective(objective),
    mix: getCreativeMixByTier(tier),
    awareness_level: awareness,
    objective,
  };
}
