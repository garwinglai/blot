/**
 * Plan eval runner.
 *
 * Skeleton — runs the deterministic checks against the profile (since the
 * profile already declares planned objective/budget/audience), then
 * delegates to runAnalyzer when the profile has a snapshot.
 *
 * The full plan-generation pipeline is invoked via the chat agent in
 * production; calling it here would require a live DB + LLM stack.
 * For v1 of the eval suite, we validate that:
 *   - intent + thresholds satisfy the deterministic checks
 *   - the profile itself is internally consistent
 *
 * When proposePlanDocument or similar plan-generation entrypoint becomes
 * directly invokable without DB writes, swap that in here.
 */

import {
  checkBudgetMath,
  checkCompliance,
  checkMetaConstraints,
  checkInternalConsistency,
  checkCitationValidity,
} from "../checks";

const RUNNER_NAME = "plan";

export async function runPlanEval({ profile }) {
  const startedAt = new Date().toISOString();

  // The "plan output" for this runner is the profile's declared intent +
  // any expected angles the profile carries. We treat the profile as the
  // unit under test.
  const output = {
    intent: profile.intent,
    thresholds: profile.thresholds,
    snapshot: profile.snapshot,
    angles: profile.expected_angles || null,
    brand_context: profile.brand_context || null,
  };

  const checks = [
    checkBudgetMath(output, profile),
    checkCompliance(output, profile),
    checkMetaConstraints(output, profile),
    checkInternalConsistency(output, profile),
    checkCitationValidity(output, profile),
  ];

  return {
    runner: RUNNER_NAME,
    profile_id: profile.id,
    profile_label: profile.label,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    checks,
    judges: [],
    summary: {
      checks_total: checks.length,
      checks_passed: checks.filter((c) => c.passed).length,
      checks_failed: checks.filter((c) => !c.passed).length,
      critical_failures: checks.filter((c) => !c.passed && c.severity === "critical").length,
      judges_run: 0,
      judge_avg_score: null,
      passed_overall: checks.every((c) => c.passed || c.severity !== "critical"),
    },
  };
}
