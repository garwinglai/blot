/**
 * Plan eval runner — grades what the strategist ACTUALLY decides for a business.
 *
 * ## ⚠️ THIS USED TO GRADE THE FIXTURE AGAINST ITSELF
 *
 * The old runner built its "plan output" out of the profile: the profile's declared
 * intent, and `profile.expected_angles`, which are HAND-WRITTEN in the profile JSON. So
 * every check compared a fixture to itself, every profile passed, and the suite reported
 * green while the plan pipeline was never once invoked. A suite that cannot fail is worse
 * than no suite: it is a green light nobody earned.
 *
 * Its own header named the unblock — a plan entrypoint invocable without DB writes. That
 * exists (`runAdaptiveStrategist`, already used by the strategist's T1 harness) and the
 * missing piece was only the adapter between the two fixture vocabularies. See
 * profileToStrategistInput.
 *
 * ## ⚠️ WITHOUT A KEY IT REPORTS SKIPPED, NEVER PASSED
 *
 * The strategist is an LLM call. With no API key there is nothing to grade, and the one
 * thing this runner must never do again is report a pass for work it did not do.
 */

import {
  checkBudgetMath,
  checkCompliance,
  checkMetaConstraints,
  checkInternalConsistency,
  checkCitationValidity,
} from "../checks";
import { makeJudgeResult } from "../judges/judgeShape";
import { strategistInputFromProfile } from "./profileToStrategistInput";

const RUNNER_NAME = "plan";

/** Scores out of 10 from judgeChoice, on the 1-5 scale every judge here reports. */
function toFiveScale(n) {
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(5, 1 + (n / 10) * 4));
}

function summarize(checks, judges) {
  const scored = judges.filter((j) => j && Number.isFinite(j.score));
  return {
    checks_total: checks.length,
    checks_passed: checks.filter((c) => c.passed).length,
    checks_failed: checks.filter((c) => !c.passed).length,
    critical_failures: checks.filter((c) => !c.passed && c.severity === "critical").length,
    judges_run: scored.length,
    judge_avg_score: scored.length
      ? Math.round((scored.reduce((s, j) => s + j.score, 0) / scored.length) * 10) / 10
      : null,
    passed_overall: checks.every((c) => c.passed || c.severity !== "critical"),
  };
}

export async function runPlanEval({ profile }) {
  const startedAt = new Date().toISOString();
  const base = {
    runner: RUNNER_NAME,
    profile_id: profile.id,
    profile_label: profile.label,
    started_at: startedAt,
  };

  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENROUTER_API_KEY) {
    return {
      ...base,
      finished_at: new Date().toISOString(),
      skipped: "no_api_key",
      checks: [],
      judges: [],
      summary: {
        checks_total: 0, checks_passed: 0, checks_failed: 0, critical_failures: 0,
        judges_run: 0, judge_avg_score: null,
        /**
         * ⚠️ null, NOT true. "Nothing ran" is not "everything passed", and reporting the
         * second is the exact failure this rewrite exists to end.
         */
        passed_overall: null,
      },
    };
  }

  // Imported lazily so a keyless run never pays to load the model stack.
  const { runAdaptiveStrategist } = await import("@/lib/ai/agents/strategist/adaptiveStrategist/runAdaptiveStrategist");
  const { buildAdaptiveStrategistInput } = await import("@/lib/ai/agents/strategist/adaptiveStrategist/buildAdaptiveStrategistInput");
  const { judgeChoice, verdictPasses } = await import("@/lib/ai/agents/strategist/adaptiveStrategist/judgeChoice");

  const { contextSnapshot, workingDraft, statedIntent } = strategistInputFromProfile(profile);

  let choice = null;
  let runError = null;
  try {
    const builderInput = buildAdaptiveStrategistInput({ workingDraft, contextSnapshot });
    const result = await runAdaptiveStrategist({
      builderInput,
      contextSnapshot,
      economics: builderInput?.economics || null,
      statedIntent,
    });
    choice = result?.choice || null;
  } catch (err) {
    runError = err?.message || String(err);
  }

  if (!choice) {
    return {
      ...base,
      finished_at: new Date().toISOString(),
      /**
       * ⚠️ A FAILURE TO PRODUCE A PLAN IS A FAILED EVAL, NOT A SKIPPED ONE. The pipeline
       * was invoked and did not come back with a strategy, which is the single worst
       * outcome this suite can observe.
       */
      checks: [{
        name: "plan_produced",
        passed: false,
        severity: "critical",
        reason: runError || "the strategist returned no choice",
      }],
      judges: [],
      summary: {
        checks_total: 1, checks_passed: 0, checks_failed: 1, critical_failures: 1,
        judges_run: 0, judge_avg_score: null, passed_overall: false,
      },
    };
  }

  /**
   * The REAL output now, not the profile restated. `intent` carries what the strategist
   * decided so a check comparing it to the profile's expectation is comparing two
   * different things for the first time.
   */
  const output = {
    intent: {
      objective: choice.objective,
      planned_optimization_event: choice.conversion_event,
      planned_audience_role: choice.audience_role || profile.intent?.planned_audience_role,
      planned_daily_budget_cents: profile.intent?.planned_daily_budget_cents,
      planned_geo: profile.intent?.planned_geo,
    },
    structure_approach: choice.structure_approach,
    bet: choice.bet || null,
    angle_directions: choice.angle_directions || null,
    thresholds: profile.thresholds,
    snapshot: profile.snapshot,
    brand_context: profile.brand_context || null,
  };

  const checks = [
    checkBudgetMath(output, profile),
    checkCompliance(output, profile),
    checkMetaConstraints(output, profile),
    checkInternalConsistency(output, profile),
    checkCitationValidity(output, profile),
    /**
     * ⚠️ THE EXPECTATION IS GRADED AGAINST THE CHOICE, WHICH IS THE POINT OF THE REWRITE.
     * A profile that declares an objective is declaring the right answer, so a strategist
     * landing somewhere else is a real failure and must read as one.
     */
    objectiveMatchesExpectation(choice, profile),
  ];

  /**
   * ⚠️ judgeChoice HAD NO CALLER OUTSIDE ONE TEST FILE. It is the judge that asks whether
   * a strategy is unmistakably about THIS business rather than a template, which is the
   * whole risk of an LLM strategist. Wiring it here is what makes the suite grade quality
   * rather than shape.
   */
  const judges = [];
  try {
    const verdict = await judgeChoice({ contextSnapshot, choice, statedIntent });
    if (verdict) {
      judges.push(makeJudgeResult({
        name: "choice_quality",
        score: toFiveScale((verdict.specificity_score + verdict.grounding_score) / 2),
        reasoning: `specificity: ${verdict.specificity_reason} | grounding: ${verdict.grounding_reason}`,
        sub_scores: {
          specificity: toFiveScale(verdict.specificity_score),
          grounding: toFiveScale(verdict.grounding_score),
          objective_fit: verdict.objective_fit ? 5 : 1,
          not_generic: verdict.is_generic_slop ? 1 : 5,
        },
      }));
      checks.push({
        name: "choice_passes_judge",
        passed: verdictPasses(verdict),
        severity: "critical",
        reason: verdictPasses(verdict)
          ? "specific and grounded"
          : `ungrounded or generic: ${JSON.stringify(verdict.ungrounded_claims || [])}`,
      });
    }
  } catch (err) {
    judges.push(makeJudgeResult({
      name: "choice_quality", score: 1,
      reasoning: `judge failed to run: ${err?.message || err}`,
    }));
  }

  return {
    ...base,
    finished_at: new Date().toISOString(),
    choice,
    checks,
    judges,
    summary: summarize(checks, judges),
  };
}

/** Did the strategist land on the objective this business obviously calls for? */
function objectiveMatchesExpectation(choice, profile) {
  const expected = profile?.intent?.objective || null;
  if (!expected) {
    return {
      name: "objective_expectation",
      passed: true,
      severity: "warning",
      reason: "profile declares no expected objective",
    };
  }
  const got = choice.objective;
  return {
    name: "objective_expectation",
    passed: got === expected,
    severity: "critical",
    reason: got === expected ? `chose ${got}` : `expected ${expected}, chose ${got}`,
  };
}
