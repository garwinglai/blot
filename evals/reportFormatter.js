/**
 * Eval report formatter.
 *
 * Two outputs from one structured report:
 *   - JSON: written to evals/reports/<timestamp>.json
 *   - Console: terse pass/fail summary for the operator
 *
 * Keeps formatting pure so tests can assert exact strings.
 */

const STATUS_OK = "✓";    // ✓
const STATUS_FAIL = "✗";   // ✗

/**
 * Render a single runner result to a console-friendly string.
 */
export function formatRunnerResult(result, { showJudgeReasoning = false } = {}) {
  if (!result) return "(no result)";
  const lines = [];
  const passedAll = result.summary?.passed_overall;
  const badge = passedAll ? STATUS_OK : STATUS_FAIL;
  lines.push(
    `${badge} ${result.profile_id} · ${result.runner} ` +
      `(${result.summary?.checks_passed}/${result.summary?.checks_total} checks` +
      (result.summary?.judges_run
        ? `, judges avg ${result.summary.judge_avg_score}/5`
        : "") +
      ")",
  );

  if (result.halt_pass) {
    lines.push(`    halted at: ${result.halt_pass}`);
  }
  if (result.llm_declined) {
    lines.push(`    llm declined: ${result.llm_decline_reason || "(no reason)"}`);
  }
  if (Array.isArray(result.checks)) {
    for (const c of result.checks) {
      const cb = c.passed ? STATUS_OK : STATUS_FAIL;
      const sev = c.passed ? "" : `(${c.severity}) `;
      lines.push(`    ${cb} ${c.name}: ${sev}${c.reason}`);
    }
  }
  if (Array.isArray(result.judges) && result.judges.length > 0) {
    for (const j of result.judges) {
      lines.push(`    ★ ${j.name}: ${j.score}/5`);
      if (showJudgeReasoning && j.reasoning) {
        lines.push(`        ↳ ${j.reasoning.split("\n")[0].slice(0, 200)}`);
      }
    }
  }
  return lines.join("\n");
}

/**
 * Render the overall run summary across many runner results.
 */
export function formatRunSummary(results) {
  const total = results.length;
  const passed = results.filter((r) => r?.summary?.passed_overall).length;
  const criticalFails = results.reduce(
    (s, r) => s + (r?.summary?.critical_failures || 0),
    0,
  );
  const judgeRuns = results.reduce(
    (s, r) => s + (r?.summary?.judges_run || 0),
    0,
  );
  const judgeScores = results
    .map((r) => r?.summary?.judge_avg_score)
    .filter((s) => typeof s === "number");
  const judgeAvg = judgeScores.length > 0
    ? Math.round((judgeScores.reduce((s, v) => s + v, 0) / judgeScores.length) * 10) / 10
    : null;
  return [
    "",
    "── Run summary ──────────────────────────────────",
    `Passed:           ${passed}/${total} runs`,
    `Critical fails:   ${criticalFails}`,
    `Judges run:       ${judgeRuns}` + (judgeAvg ? ` (avg ${judgeAvg}/5)` : ""),
    "─────────────────────────────────────────────────",
    "",
  ].join("\n");
}

/**
 * Build the JSON report shape that gets written to disk.
 */
export function buildJsonReport({ results, args, startedAt, finishedAt }) {
  return {
    version: 1,
    generated_at: finishedAt,
    started_at: startedAt,
    duration_ms: new Date(finishedAt).getTime() - new Date(startedAt).getTime(),
    args,
    summary: {
      total_runs: results.length,
      passed_runs: results.filter((r) => r?.summary?.passed_overall).length,
      critical_failures: results.reduce(
        (s, r) => s + (r?.summary?.critical_failures || 0),
        0,
      ),
    },
    results,
  };
}

/**
 * Compare two run reports + return a regression diff.
 * Useful for `npm run eval -- --compare <prev>`.
 */
export function diffReports(prev, current) {
  if (!prev || !current) return { ok: false, reason: "missing report" };

  const byKey = (r) => `${r.profile_id}::${r.runner}`;
  const prevMap = Object.fromEntries((prev.results || []).map((r) => [byKey(r), r]));
  const currMap = Object.fromEntries((current.results || []).map((r) => [byKey(r), r]));

  const regressions = [];
  const improvements = [];

  for (const key of Object.keys(currMap)) {
    const p = prevMap[key];
    const c = currMap[key];
    if (!p) continue;
    if (p.summary.passed_overall && !c.summary.passed_overall) {
      regressions.push({ run: key, was_passing: true });
    } else if (!p.summary.passed_overall && c.summary.passed_overall) {
      improvements.push({ run: key });
    }

    // Judge-score deltas (only when both runs had judges)
    if (
      typeof p.summary?.judge_avg_score === "number" &&
      typeof c.summary?.judge_avg_score === "number"
    ) {
      const delta = c.summary.judge_avg_score - p.summary.judge_avg_score;
      if (delta <= -0.5) {
        regressions.push({ run: key, judge_score_delta: delta });
      } else if (delta >= 0.5) {
        improvements.push({ run: key, judge_score_delta: delta });
      }
    }
  }

  return { ok: true, regressions, improvements };
}
