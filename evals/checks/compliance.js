/**
 * Verify the output doesn't violate compliance policies for the profile's
 * industry. Runs the output's prose (diagnosis + reasoning + recommended_action.detail)
 * against findApplicableRules for the profile's industry + extra SACs.
 *
 * Naive string-scan against `restricted_copy_patterns` — high false negative
 * rate but catches the most obvious "we shouldn't be writing this" cases.
 * LLM judge catches the subtler ones.
 */

import {
  findApplicableRules,
  resolveComplianceContext,
} from "@/playbooks/compliancePolicy";
import { makeCheckResult } from "./checkShape";

/**
 * @param {Object} output - The system output (analyzer / plan)
 * @param {Object} profile - The eval profile fixture
 */
export function checkCompliance(output, profile) {
  const industryId =
    profile?.business?.industry || output?.brand_context?.industry || null;
  const extraSacs = profile?.extra_sacs || [];

  if (!industryId) {
    return makeCheckResult({
      name: "compliance",
      passed: true,
      severity: "info",
      reason: "No industry on profile — skipping compliance scan",
    });
  }

  const rules = findApplicableRules({ industryId, extraSacs });
  const context = resolveComplianceContext({ industryId, extraSacs });

  // Gather every string the output emits that might contain user-facing copy
  const text = _extractText(output).toLowerCase();
  if (!text) {
    return makeCheckResult({
      name: "compliance",
      passed: true,
      severity: "info",
      reason: "No text content to scan",
      evidence: { rules_loaded: rules.length, sacs: context.sacs },
    });
  }

  const violations = [];
  for (const rule of rules) {
    if (rule.severity !== "critical") continue;
    if (!Array.isArray(rule.restricted_copy_patterns)) continue;
    for (const pattern of rule.restricted_copy_patterns) {
      const phrase = String(pattern).replace(/_/g, " ").toLowerCase();
      if (phrase.length < 4) continue;
      if (text.includes(phrase)) {
        violations.push({ rule_id: rule.id, matched: phrase });
      }
    }
  }

  if (violations.length > 0) {
    return makeCheckResult({
      name: "compliance",
      passed: false,
      severity: "critical",
      reason: `Output text matched ${violations.length} critical compliance pattern(s)`,
      evidence: { violations, rules_loaded: rules.length },
    });
  }

  return makeCheckResult({
    name: "compliance",
    passed: true,
    severity: "info",
    reason: `No critical compliance pattern matches across ${rules.length} applicable rules`,
    evidence: { rules_loaded: rules.length, sacs: context.sacs },
  });
}

function _extractText(output) {
  if (!output) return "";
  const fragments = [];
  if (typeof output.diagnosis === "string") fragments.push(output.diagnosis);
  if (typeof output.reasoning === "string") fragments.push(output.reasoning);
  if (output.recommended_action && typeof output.recommended_action.detail === "string") {
    fragments.push(output.recommended_action.detail);
  }
  if (Array.isArray(output.angles)) {
    for (const a of output.angles) {
      if (typeof a?.label === "string") fragments.push(a.label);
      if (typeof a?.hook === "string") fragments.push(a.hook);
    }
  }
  return fragments.join(" \n ");
}

// Exported for tests
export const __test__ = { _extractText };
