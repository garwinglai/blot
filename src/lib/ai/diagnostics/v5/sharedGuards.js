/**
 * v5 Phase F — Hard never-allowed list enforcement (master §16).
 *
 * Three guards used by every LLM diagnostic site below.  The guards are
 * pre-pass regex / list checks that run BEFORE the Zod schema validation;
 * they protect against semantic leaks the schema can't catch (an LLM
 * dutifully filling a string field with "$45 CPA" still trips guard #1).
 *
 * Failure protocol (master §16): retry once with constraint reminder, then
 * fall back to canned text via cannedFallbacks.js.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16 verbatim | confidence: HIGH.
 */

// Source: master §16 hard never-allowed #1, #4 — no numeric leak | confidence: HIGH
const NUMERIC_LEAK_PATTERNS = [
  /\$\s?\d/,                           // $45, $ 45
  /\d+\s?(cents?|cpa|cpm|roas|ctr)/i,  // "45 cents", "2.5 CPA"
  /\d+(\.\d+)?\s?%/,                   // "12%", "1.5 %"
  /\b\d{3,}\b/,                        // bare 3+ digit numbers (likely budget/threshold)
];

export function assertNoNumericLeak(text) {
  if (typeof text !== "string") return { ok: true };
  for (const pat of NUMERIC_LEAK_PATTERNS) {
    if (pat.test(text)) return { ok: false, reason: `numeric_leak: matched ${pat}` };
  }
  return { ok: true };
}

// Source: master §16 hard never-allowed #5 — must cite evidence | confidence: HIGH
// Citation must reference an input field (e.g., "based on hook_rate_pct=...",
// "the observed value", "the band low") OR include a markdown-style cite ([1]).
const CITATION_TOKENS = [
  "observed", "band", "expected", "input", "based on", "according to", "rate", "metric",
];

export function assertCitationPresent(text) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, reason: "empty_text" };
  const lower = text.toLowerCase();
  if (CITATION_TOKENS.some((t) => lower.includes(t))) return { ok: true };
  if (/\[\d+\]/.test(text)) return { ok: true };
  return { ok: false, reason: "citation_missing" };
}

// Source: master §16 hard never-allowed #3 — only deterministic fix levers | confidence: HIGH
export function assertWithinFixLeverList(actionType, allowedLevers) {
  if (!allowedLevers?.length) return { ok: true };
  if (allowedLevers.includes(actionType)) return { ok: true };
  return { ok: false, reason: `action_not_in_allowed_levers: ${actionType}` };
}

/**
 * Composite validator — runs all three guards over a single LLM output object.
 * Returns first failure or { ok: true }.
 */
export function validateLlmOutput({ text, actionType, allowedLevers } = {}) {
  const numericCheck = assertNoNumericLeak(text);
  if (!numericCheck.ok) return numericCheck;
  const citationCheck = assertCitationPresent(text);
  if (!citationCheck.ok) return citationCheck;
  if (actionType) {
    const leverCheck = assertWithinFixLeverList(actionType, allowedLevers);
    if (!leverCheck.ok) return leverCheck;
  }
  return { ok: true };
}
