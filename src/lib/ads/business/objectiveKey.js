/**
 * Normalize any objective representation to a coarse comparison key.
 *
 * product_learnings.objective is stored inconsistently — Meta enums
 * ("OUTCOME_LEADS") from Blot plans, human labels ("Lead Generation") from
 * inferred/imported plans, and the plan's own "OUTCOME_SALES"/"OUTCOME_LEADS"
 * choice. To match learnings like-for-like we compare on this key, not the raw
 * string. A Leads CPA and a Sales CPA are different events and must never blend.
 *
 * Returns null when it can't classify — callers treat null as "no objective to
 * match on" (use all priors) rather than forcing a bad bucket.
 */
export function normalizeObjectiveKey(objective) {
  if (!objective || typeof objective !== "string") return null;
  const s = objective.toLowerCase();
  if (s.includes("sale") || s.includes("conversion") || s.includes("purchase")) return "sales";
  if (s.includes("lead")) return "leads";
  if (s.includes("traffic") || s.includes("link_click")) return "traffic";
  if (s.includes("awareness") || s.includes("reach")) return "awareness";
  if (s.includes("engagement")) return "engagement";
  if (s.includes("app")) return "app";
  return null;
}
