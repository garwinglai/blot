/**
 * Pure helpers for PlanningPill.
 *
 * Extracted so they can be unit tested without a browser environment
 * (no jsdom in the project). The .jsx component imports from here.
 *
 * Mirrors src/lib/ai/agents/blot/stateHelpers — required fields and the
 * unset check stay aligned with the agent's view of completeness. If the
 * agent's nextRequiredField says "Audience next," the pill should also
 * show audience unfilled.
 */

export const REQUIRED_FIELD_LABELS = [
  ["product_id_choice", "Product"],
  ["budget_choice", "Budget"],
  ["audience_choice", "Audience"],
  ["geo_choice", "Geo"],
];

export function isFilled(value) {
  if (value == null || value === "") return false;
  if (Array.isArray(value) && value.length === 0) return false;
  if (typeof value === "object" && Object.keys(value).length === 0) return false;
  return true;
}

export function computePillState(workingDraft) {
  if (!workingDraft) return null;
  const inputs = workingDraft.user_inputs || {};
  const filledFields = REQUIRED_FIELD_LABELS.filter(([k]) => isFilled(inputs[k]));
  return {
    title: workingDraft.title || "Untitled plan",
    filled: filledFields.length,
    total: REQUIRED_FIELD_LABELS.length,
    isComplete: filledFields.length === REQUIRED_FIELD_LABELS.length,
    fields: REQUIRED_FIELD_LABELS.map(([k, label]) => ({ key: k, label, filled: isFilled(inputs[k]) })),
  };
}
