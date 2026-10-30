import { normalizeFactValue, factScopeFor } from "@/lib/ai/agents/analyst/tools/recordAnalysisOutcome";

/**
 * The owner answering a question from its card, with no chat in between.
 *
 * ⚠️ THE NUMBER IS READ HERE, NOT BY A MODEL. A question that feeds the economics carries its
 * `fact_key` and `answer_kind` from the analyzer, so the unit is already known and only the
 * number has to come out of what they typed. normalizeFactValue does the one dollars→cents and
 * percent→fraction step, the same as record_analysis_outcome, so both paths store alike.
 *
 * A numeric question with no number in the answer is refused rather than saved as text: the
 * card would turn green while the profit math never got the value it asked for.
 */

const NUM = String.raw`(\d+(?:\.\d+)?)\s*(k)?`;

/** The number in a typed answer: "1 in 4" and "1 out of 4" as a fraction, "20-30%" as the
 *  middle, "$2.5k" as 2500, otherwise the first number. Commas are thousands. null if none. */
export function readNumber(text) {
  const s = String(text || "").replace(/,/g, "").toLowerCase();
  const num = (n, k) => Number(n) * (k ? 1000 : 1);
  const outOf = s.match(new RegExp(`${NUM}\\s*(?:in|out of|/)\\s*${NUM}`));
  if (outOf && num(outOf[3], outOf[4]) > 0) return num(outOf[1], outOf[2]) / num(outOf[3], outOf[4]);
  const range = s.match(new RegExp(`${NUM}\\s*%?\\s*(?:-|–|to)\\s*\\$?${NUM}`));
  if (range) return (num(range[1], range[2]) + num(range[3], range[4])) / 2;
  const one = s.match(new RegExp(NUM));
  return one ? num(one[1], one[2]) : null;
}

const NEEDS_NUMBER = {
  ratio: "Blot needs a number here, like 25%.",
  dollars: "Blot needs a dollar amount here, like $250.",
  number: "Blot needs a number here, like 3.",
};

/**
 * The ledger update for an answered question.
 * @returns {{ update?: object, fact?: object, error?: string }}
 */
export function buildAnswerUpdate(existing, answer, nowIso) {
  const text = String(answer || "").trim().slice(0, 1000);
  if (!text) return { error: "Type an answer first." };

  const signalData = { ...(existing.signal_data || {}), answered_by: "owner" };
  delete signalData.dismissed_at;
  const update = { status: "answered", resolved_at: nowIso, answer_text: text, signal_data: signalData };

  const { fact_key: key, answer_kind: unit } = existing.signal_data || {};
  if (!key || !NEEDS_NUMBER[unit]) return { update };

  // normalizeFactValue reads null as 0, so no number has to stop here.
  const n = readNumber(text);
  const value = n == null ? null : normalizeFactValue(n, unit);
  if (value == null) return { error: NEEDS_NUMBER[unit] };
  const fact = { key, value, unit: unit === "dollars" ? "cents" : unit };
  Object.assign(update, { is_durable_fact: true, fact_key: key, fact_value: value, fact_unit: fact.unit, fact_scope: factScopeFor(key) });
  return { update, fact };
}
