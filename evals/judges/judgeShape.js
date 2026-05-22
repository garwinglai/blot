/**
 * Shared shape for LLM judges. Each judge returns a 1-5 score + reasoning.
 *
 *   { name, score (1-5), reasoning, sub_scores? }
 *
 * The CLI averages scores when multiple judges grade the same axis.
 * Multi-judge consensus mitigates the variance in any single judge.
 */

export function makeJudgeResult({ name, score, reasoning, sub_scores = null }) {
  if (!name) throw new Error("makeJudgeResult: name required");
  const s = Number(score);
  if (!Number.isFinite(s) || s < 1 || s > 5) {
    throw new Error(`makeJudgeResult: score must be 1-5; got ${score}`);
  }
  return {
    name,
    score: Math.round(s * 10) / 10,  // 1 decimal
    reasoning: String(reasoning || ""),
    sub_scores,
  };
}
