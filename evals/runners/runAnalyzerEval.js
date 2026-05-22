/**
 * Analyzer eval runner.
 *
 * Feeds a profile fixture through the live 9-pass diagnostic +
 * LLM analyst + guardrails (Phase 7) and runs every applicable
 * deterministic check + LLM judge against the result.
 *
 * No real Supabase needed — the profile fixture carries its own
 * snapshot, so we bypass runCampaignSnapshot and feed straight into
 * runAnalysisPasses + runAnalystLlm.
 */

import { runAnalysisPasses } from "@/services/analysis/runAnalysisPasses";
import { runAnalystLlm } from "@/services/analysis/runAnalystLlm";
import { validateAnalystOutput } from "@/services/analysis/validateAnalystOutput";
import {
  checkBudgetMath,
  checkCompliance,
  checkInternalConsistency,
  checkMetaConstraints,
  checkCitationValidity,
} from "../checks";
import { judgeStrategyCoherence, judgeAngleQuality } from "../judges";

const RUNNER_NAME = "analyzer";

export async function runAnalyzerEval({ profile, useLlmJudges = true }) {
  const startedAt = new Date().toISOString();

  // 1. Run the deterministic passes
  const passOutput = await runAnalysisPasses({
    snapshot: profile.snapshot,
    plan: { id: profile.snapshot?.plan_id, plan_data: { product: profile.product, intent: profile.intent } },
    thresholds: profile.thresholds || null,
  });

  // 2. Layer 2 — LLM analyst
  let llmOutput = { declined: true, decline_reason: "skipped (no live LLM credentials available in CI)" };
  try {
    llmOutput = await runAnalystLlm({
      snapshot: profile.snapshot,
      passResults: passOutput.results,
      thresholds: profile.thresholds || null,
    });
  } catch (err) {
    llmOutput = { declined: true, decline_reason: err.message };
  }

  // 3. Layer 3 — guardrails
  const validation = validateAnalystOutput(llmOutput, {
    snapshot: profile.snapshot,
    passResults: passOutput.results,
  });

  // 4. Deterministic checks
  const output = {
    ...validation.output,
    snapshot: profile.snapshot,  // exposes snapshot to checks
  };
  const checks = [
    checkBudgetMath(output, profile),
    checkCompliance(output, profile),
    checkMetaConstraints(output, profile),
    checkInternalConsistency(output, profile),
    checkCitationValidity(output, profile),
  ];

  // 5. LLM judges (skippable for CI)
  const judges = [];
  if (useLlmJudges && !llmOutput.declined) {
    const [coherence, angle] = await Promise.all([
      judgeStrategyCoherence({ output: validation.output, profile }).catch(() => null),
      judgeAngleQuality({ output: validation.output, profile }).catch(() => null),
    ]);
    if (coherence) judges.push(coherence);
    if (angle) judges.push(angle);
  }

  // 6. Aggregate
  const summary = _summarize(checks, judges);

  return {
    runner: RUNNER_NAME,
    profile_id: profile.id,
    profile_label: profile.label,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    pass_results: passOutput.results.map((r) => ({
      pass_name: r.pass_name,
      status: r.status,
      findings_count: r.findings?.length || 0,
      halt_downstream: r.halt_downstream,
    })),
    halt_pass: passOutput.halt_pass,
    llm_declined: !!llmOutput.declined,
    llm_decline_reason: llmOutput.declined ? llmOutput.decline_reason : null,
    analyst_output: validation.output,
    surfaced: validation.surfaced,
    confidence: validation.confidence,
    checks,
    judges,
    summary,
  };
}

function _summarize(checks, judges) {
  const total = checks.length;
  const passed = checks.filter((c) => c.passed).length;
  const criticalFailures = checks.filter((c) => !c.passed && c.severity === "critical").length;
  const judgeAvg = judges.length > 0
    ? judges.reduce((s, j) => s + (j.score || 0), 0) / judges.length
    : null;
  return {
    checks_total: total,
    checks_passed: passed,
    checks_failed: total - passed,
    critical_failures: criticalFailures,
    judges_run: judges.length,
    judge_avg_score: judgeAvg ? Math.round(judgeAvg * 10) / 10 : null,
    passed_overall: criticalFailures === 0,
  };
}

// Exported for tests
export const __test__ = { _summarize };
