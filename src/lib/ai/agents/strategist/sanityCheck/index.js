/**
 * Sanity check orchestrator.
 *
 * NOT a validation framework. Three thin checks for hard Meta-API constraints
 * that would fail at push time:
 *   1. checkCatalogForAsc — ASC requires catalog
 *   2. checkPixelEventExists — optimization_event needs pixel volume
 *   3. autoInjectExclusion — defensive injection (mutation, not check)
 *
 * Plus numeric-leak guard from the LLM articulator's result.
 *
 * Single retry on hard rejection. If still failing → caller falls back to
 * minimalSafeFallback. NO multi-step retry framework.
 */

import { checkCatalogForAsc } from "./checkCatalogForAsc";
import { checkPixelEventExists } from "./checkPixelEventExists";
import { autoInjectExclusion } from "./autoInjectExclusion";
import { detectNumericLeak } from "../llmPlanGenerator/schema";

/**
 * @param {Object} plan - validated by Zod, NOT yet checked for Meta capability
 * @param {Object} ctx - { decision_context, working_draft, context_snapshot }
 * @returns {{
 *   ok: boolean,
 *   plan: Object,                   // possibly-mutated by autoInjectExclusion
 *   errors: Array<{ path, severity, message, suggested_value?, suggested_value_reason?, remediation_options? }>,
 *   exclusion_auto_injected: { audience_id: string } | null,
 * }}
 */
export function sanityCheck(plan, ctx) {
  if (!plan || typeof plan !== "object") {
    return { ok: false, plan, errors: [{ severity: "blocker", message: "no_plan_to_check" }], exclusion_auto_injected: null };
  }

  // Step 1: defensive injection (mutates plan; never errors)
  const injectionResult = autoInjectExclusion(plan, ctx);
  const workingPlan = injectionResult.plan;
  const exclusionAutoInjected = injectionResult.injected
    ? { audience_id: injectionResult.audienceId }
    : null;
  if (injectionResult.injected) {
    console.log("[strategist:sanity] auto-injected customer-list exclusion", { audience_id: injectionResult.audienceId });
  }

  // Step 2: hard checks
  const errors = [];
  const catalogResult = checkCatalogForAsc(workingPlan, ctx);
  errors.push(...catalogResult.errors);
  const pixelResult = checkPixelEventExists(workingPlan, ctx);
  errors.push(...pixelResult.errors);

  // Step 3: numeric-leak guard on cosmetic copy
  if (workingPlan.hypothesis_bet && detectNumericLeak(workingPlan.hypothesis_bet)) {
    errors.push({
      path: "hypothesis_bet",
      severity: "blocker",
      message: "hypothesis_bet contains numeric content ($, %, CPA, etc.). Cosmetic copy must not include concrete numbers — those go in the structured 'computed' block, not free text.",
      suggested_value_reason: "Rewrite hypothesis_bet as a plain-English strategic bet without numerics.",
    });
  }
  for (const r of (workingPlan.restraint_reasons || [])) {
    if (detectNumericLeak(r.reason)) {
      errors.push({
        path: "restraint_reasons[].reason",
        severity: "blocker",
        message: `restraint_reasons.reason contains numerics: "${r.reason}". Rewrite without $, %, or per-event cost claims.`,
      });
    }
  }

  return {
    ok: errors.length === 0,
    plan: workingPlan,
    errors,
    exclusion_auto_injected: exclusionAutoInjected,
  };
}

/**
 * Format sanity check errors as a structured message the LLM can act on.
 * Used by the orchestrator's single retry: feed this back to the LLM with
 * a "fix these and re-propose" instruction.
 */
export function formatErrorsForLLMRetry(errors) {
  const lines = [
    "Plan failed sanity check. Fix the following and re-propose:",
    "",
  ];
  for (const e of errors) {
    lines.push(`- [${e.path}] ${e.message}`);
    if (e.suggested_value != null) {
      lines.push(`  → Suggested value: ${typeof e.suggested_value === "string" ? e.suggested_value : JSON.stringify(e.suggested_value)}`);
    }
    if (e.suggested_value_reason) {
      lines.push(`  → Why: ${e.suggested_value_reason}`);
    }
    if (Array.isArray(e.remediation_options)) {
      lines.push(`  → Options:`);
      for (const opt of e.remediation_options) {
        lines.push(`     • ${opt.type}: ${opt.details}`);
      }
    }
  }
  return lines.join("\n");
}

export { checkCatalogForAsc, checkPixelEventExists, autoInjectExclusion };
