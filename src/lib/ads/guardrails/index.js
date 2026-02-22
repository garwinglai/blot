/**
 * Guardrail engine — BLOCK only on Meta violations; all else is advisory.
 *
 * BLOCKING: unsupported objectives (app), budget below Meta minimum (budgetFeasibility)
 * ADVISORY: budget recommendation, signal density, ad set count, audience strategy
 * Tier-aware: budgetTier (tier_0..tier_3) affects max ad sets and audience recs.
 */

import { supportedObjectives } from "./supportedObjectives.js";
import { budgetFeasibility } from "./budgetFeasibility.js";
import { signalDensity } from "./signalDensity.js";
import { maxAdSetLogic } from "./maxAdSetLogic.js";
import { audienceStrategy } from "./audienceStrategy.js";

/**
 * Run guardrails. Return first blocking failure or { pass: true, results, warnings }.
 * @param {object} draft - { budget_total_cents, objective, ad_sets }
 * @param {object} [options] - { metaMinimums, budgetTier }
 */
export function runGuardrails(draft, options = {}) {
  const results = [];
  const warnings = [];

  const rApp = supportedObjectives(draft);
  results.push({ name: "supportedObjectives", ...rApp });
  if (!rApp.pass) return { pass: false, error: rApp.error, suggestion: rApp.suggestion, results };

  const r0 = budgetFeasibility(draft, options.metaMinimums);
  results.push({ name: "budgetFeasibility", ...r0 });
  if (!r0.pass) return { pass: false, error: r0.error, suggestion: r0.suggestion, results };
  if (r0.warning) warnings.push(r0.warning);

  const r1 = signalDensity(draft, options.budgetTier);
  results.push({ name: "signalDensity", ...r1 });
  if (r1.warning) warnings.push(r1.warning);

  const r2 = maxAdSetLogic(draft, options.budgetTier);
  results.push({ name: "maxAdSetLogic", ...r2 });
  if (r2.warning) warnings.push(r2.warning);

  const r3 = audienceStrategy(draft, options.budgetTier);
  results.push({ name: "audienceStrategy", ...r3 });
  if (r3.warning) warnings.push(r3.warning);

  return { pass: true, results, warnings };
}
