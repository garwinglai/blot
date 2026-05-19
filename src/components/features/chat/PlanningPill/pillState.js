/**
 * Pure helpers for PlanningPill.
 *
 * Field keys + fill predicates mirror the server-side schema in
 * src/lib/ai/agents/blot/stateHelpers/fields.js. The pill cannot import
 * from that module directly (component bundle vs server bundle), so the
 * predicates are duplicated here with matching logic. Keep them in sync:
 *
 *   - product_id_choice           !!ui.product_id_choice
 *   - budget_intent.confirmed_at  !!ui.budget_intent?.confirmed_at
 *   - customer_list_choice        !!ui.customer_list_choice
 *   - geo_intent                  !!ui.geo_intent
 *
 * These match what the existing intake-submit endpoint writes to
 * working_draft.user_inputs (see ActiveCardPill.isCardSubmitted).
 */

export const REQUIRED_FIELDS = [
  { key: "product_id_choice", label: "Product", isFilled: (ui) => !!ui?.product_id_choice },
  { key: "budget_intent", label: "Budget", isFilled: (ui) => !!ui?.budget_intent?.confirmed_at },
  { key: "customer_list_choice", label: "Audience", isFilled: (ui) => !!ui?.customer_list_choice },
  { key: "geo_intent", label: "Geo", isFilled: (ui) => !!ui?.geo_intent },
];

// Backwards-compat shape — kept so PlanningPill.jsx can iterate as
// [key, label] tuples (unused outside this module).
export const REQUIRED_FIELD_LABELS = REQUIRED_FIELDS.map((f) => [f.key, f.label]);

export function isFilled(value) {
  // Kept as a simple helper for any caller still using the legacy generic
  // existence check. Per-field checks now live in REQUIRED_FIELDS[].isFilled.
  if (value == null || value === "") return false;
  if (Array.isArray(value) && value.length === 0) return false;
  if (typeof value === "object" && Object.keys(value).length === 0) return false;
  return true;
}

export function computePillState(workingDraft) {
  if (!workingDraft) return null;
  const inputs = workingDraft.user_inputs || {};
  const fields = REQUIRED_FIELDS.map((f) => ({
    key: f.key,
    label: f.label,
    filled: f.isFilled(inputs),
  }));
  const filled = fields.filter((f) => f.filled).length;
  return {
    title: workingDraft.title || "Untitled plan",
    filled,
    total: REQUIRED_FIELDS.length,
    isComplete: filled === REQUIRED_FIELDS.length,
    fields,
  };
}
