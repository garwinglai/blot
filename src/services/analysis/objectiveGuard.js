/**
 * M1 monitoring guard (BLOT-GENERIC-STRATEGIST-PLAN.md §0 M1, §8).
 *
 * The v5 analyzer is deeply ecom-coupled: the 9-pass diagnostic assumes a
 * purchase funnel (impressions → ATC → checkout → purchase), a 50-purchases
 * stabilization gate, ROAS/break-even math, and leak diagnosis against that
 * funnel. Run unchanged on a LEADS / TRAFFIC / APP campaign it produces a
 * nonsensical dashboard — exactly for the non-ecom businesses this whole effort
 * is meant to serve.
 *
 * Monitoring GENERALIZATION is out of scope (a separate effort). M1 is only a
 * guard: for a clearly non-ecom objective, the ecom analyzer does NOT fire, and
 * the user sees objective-agnostic Meta-native metrics + a "deep diagnostics
 * coming for your business type" note instead.
 *
 * Design: whitelist the NON-ecom objectives. Anything ambiguous — null/missing,
 * legacy "SALES"/"CONVERSIONS", or an objective we don't recognize — falls
 * through to the ecom analyzer exactly as today, so there is ZERO regression for
 * the current all-SALES production traffic. Only an explicitly non-ecom
 * objective is suppressed.
 */

// Objectives whose campaigns must NOT run the ecom funnel analyzer. Both Meta's
// OUTCOME_* form (what the builders write to plan_data.objective) and the short
// forms used elsewhere in the codebase are listed.
const NON_ECOM_OBJECTIVES = new Set([
  "OUTCOME_LEADS",
  "LEADS",
  "OUTCOME_TRAFFIC",
  "TRAFFIC",
  "OUTCOME_AWARENESS",
  "AWARENESS",
  "OUTCOME_ENGAGEMENT",
  "ENGAGEMENT",
  "OUTCOME_APP_PROMOTION",
  "APP_PROMOTION",
  "APP",
]);

/**
 * True when the ecom funnel analyzer SHOULD run for this objective.
 * Defaults to true for anything not explicitly non-ecom (zero-regression).
 * @param {string|null|undefined} objective — plan_data.objective
 */
export function isEcomAnalyzerObjective(objective) {
  if (!objective) return true; // null/missing → legacy SALES plans, run as today
  return !NON_ECOM_OBJECTIVES.has(String(objective).toUpperCase());
}

/**
 * Plain-language label for the "deep diagnostics coming" note, mapped from the
 * objective so it reads as the user's actual business type, not jargon.
 */
export function objectiveAgnosticLabel(objective) {
  const key = String(objective || "").toUpperCase();
  if (key.includes("LEAD")) return "lead-gen";
  if (key.includes("TRAFFIC")) return "traffic";
  if (key.includes("AWARENESS")) return "awareness";
  if (key.includes("ENGAGEMENT")) return "engagement";
  if (key.includes("APP")) return "app-install";
  return "this";
}
