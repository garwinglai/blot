import { describe, it, expect } from "vitest";
import {
  formatRunnerResult,
  formatRunSummary,
  buildJsonReport,
  diffReports,
} from "../reportFormatter";

const PASS_RESULT = {
  runner: "analyzer",
  profile_id: "skincare-dtc-50day",
  profile_label: "DTC Skincare",
  checks: [
    { name: "budget_math", passed: true, severity: "info", reason: "ok" },
    { name: "compliance", passed: true, severity: "info", reason: "ok" },
  ],
  judges: [
    { name: "angle_quality", score: 4.2, reasoning: "Sharp specificity." },
    { name: "strategy_coherence", score: 4.5, reasoning: "Diagnosis fit." },
  ],
  summary: {
    checks_total: 2,
    checks_passed: 2,
    checks_failed: 0,
    critical_failures: 0,
    judges_run: 2,
    judge_avg_score: 4.35,
    passed_overall: true,
  },
};

const FAIL_RESULT = {
  ...PASS_RESULT,
  checks: [
    { name: "budget_math", passed: false, severity: "critical", reason: "CPA mismatch" },
    { name: "compliance", passed: true, severity: "info", reason: "ok" },
  ],
  summary: {
    ...PASS_RESULT.summary,
    checks_passed: 1,
    checks_failed: 1,
    critical_failures: 1,
    passed_overall: false,
  },
};

describe("formatRunnerResult", () => {
  it("renders a ✓ badge on passing runs", () => {
    const s = formatRunnerResult(PASS_RESULT);
    expect(s).toMatch(/✓/);
    expect(s).toMatch(/skincare-dtc-50day/);
    expect(s).toMatch(/2\/2 checks/);
  });

  it("renders a ✗ badge on failing runs + lists failed check", () => {
    const s = formatRunnerResult(FAIL_RESULT);
    expect(s).toMatch(/✗/);
    expect(s).toMatch(/budget_math: \(critical\) CPA mismatch/);
  });

  it("includes judge avg in summary line", () => {
    const s = formatRunnerResult(PASS_RESULT);
    expect(s).toMatch(/judges avg 4\.35\/5/);
  });

  it("includes per-judge breakdown", () => {
    const s = formatRunnerResult(PASS_RESULT);
    expect(s).toMatch(/angle_quality: 4\.2\/5/);
    expect(s).toMatch(/strategy_coherence: 4\.5\/5/);
  });

  it("shows reasoning when flag is set", () => {
    const s = formatRunnerResult(PASS_RESULT, { showJudgeReasoning: true });
    expect(s).toMatch(/Sharp specificity/);
  });

  it("handles null result", () => {
    expect(formatRunnerResult(null)).toBe("(no result)");
  });
});

describe("formatRunSummary", () => {
  it("counts passes + fails + judge avg", () => {
    const s = formatRunSummary([PASS_RESULT, FAIL_RESULT]);
    expect(s).toMatch(/Passed:\s+1\/2/);
    expect(s).toMatch(/Critical fails:\s+1/);
  });

  it("handles empty results", () => {
    const s = formatRunSummary([]);
    expect(s).toMatch(/Passed:\s+0\/0/);
  });
});

describe("buildJsonReport", () => {
  it("builds a versioned report shape", () => {
    const r = buildJsonReport({
      results: [PASS_RESULT],
      args: { profile: null },
      startedAt: "2026-05-22T00:00:00Z",
      finishedAt: "2026-05-22T00:00:05Z",
    });
    expect(r.version).toBe(1);
    expect(r.duration_ms).toBe(5000);
    expect(r.summary.total_runs).toBe(1);
    expect(r.summary.passed_runs).toBe(1);
  });
});

describe("diffReports", () => {
  it("returns ok=false when either report is missing", () => {
    expect(diffReports(null, {}).ok).toBe(false);
    expect(diffReports({}, null).ok).toBe(false);
  });

  it("flags a regression when prev passed but current fails", () => {
    const prev = { results: [PASS_RESULT] };
    const curr = { results: [FAIL_RESULT] };
    const r = diffReports(prev, curr);
    expect(r.regressions).toHaveLength(1);
    expect(r.regressions[0].was_passing).toBe(true);
  });

  it("flags an improvement when prev failed but current passes", () => {
    const prev = { results: [FAIL_RESULT] };
    const curr = { results: [PASS_RESULT] };
    const r = diffReports(prev, curr);
    expect(r.improvements).toHaveLength(1);
  });

  it("flags a judge-score regression of ≥0.5", () => {
    const prev = { results: [{ ...PASS_RESULT, summary: { ...PASS_RESULT.summary, judge_avg_score: 4.5 } }] };
    const curr = { results: [{ ...PASS_RESULT, summary: { ...PASS_RESULT.summary, judge_avg_score: 3.5 } }] };
    const r = diffReports(prev, curr);
    expect(r.regressions.some((reg) => reg.judge_score_delta === -1)).toBe(true);
  });
});
