/**
 * Tier-based constraint layer. Wraps guardrails with tier-aware logic.
 * Exports applyTierConstraints and getPromptConstraintsForTier for prompt injection.
 */

import { getBudgetTier, BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { runGuardrails } from "@/lib/ads/guardrails";

/**
 * Apply tier constraints via guardrails. Same interface as runGuardrails.
 * @param {object} draft - { budget_total_cents, objective, ad_sets }
 * @param {object} [options] - { metaMinimums, budgetTier? } — tier inferred if missing
 * @returns {{ pass: boolean, error?: string, suggestion?: string, results: object[], warnings: string[] }}
 */
export function applyTierConstraints(draft, options = {}) {
  const budgetTier = options.budgetTier ?? getBudgetTier(draft?.budget_total_cents ?? 0);
  return runGuardrails(draft, { ...options, budgetTier });
}

/**
 * Get prompt snippet for tier-specific guidance. Injected into creative/strategy prompts.
 * @param {string} budgetTier - tier_0 | tier_1 | tier_2 | tier_3
 * @returns {string}
 */
export function getPromptConstraintsForTier(budgetTier) {
  const def = budgetTier && BUDGET_TIERS[budgetTier] ? BUDGET_TIERS[budgetTier] : null;
  if (!def) return "";

  const parts = [];
  const setWord = def.maxAdSets === 1 ? "ad set" : "ad sets";
  parts.push(`Budget tier: ${def.maxAdSets} ${setWord} recommended (Meta: consolidate for faster learning).`);
  if (def.targeting === "broad") {
    parts.push("Prefer broad targeting; interest segments dilute learning at this budget.");
  }
  return parts.join(" ");
}
