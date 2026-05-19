/**
 * Compute the next intake field that needs filling, or null if intake is
 * complete. Pure. Used by:
 *   - [ACTIVE PLAN] block render (tells the LLM what to ask next)
 *   - propose_plan_document server gate (returns missing_field error)
 *   - synthetic triggers (auto-surface next card after intake-submit)
 */

import { REQUIRED_FIELDS, INTAKE_FIELDS, isFieldFilled } from "./fields";

/**
 * @param {Object|null} draft
 * @returns {string|null} field key (e.g. "customer_list_choice") or null when complete
 */
export function nextRequiredField(draft) {
  if (!draft) return REQUIRED_FIELDS[0];
  const inputs = draft.user_inputs || {};
  for (const field of REQUIRED_FIELDS) {
    if (!isFieldFilled(field, inputs)) return field;
  }
  return null;
}

/**
 * Returns true when every required field is set. Used to gate
 * propose_plan_document — if the LLM tries to propose early, the server
 * handler rejects with missing_field and the LLM re-surfaces the card.
 */
export function isIntakeComplete(draft) {
  return nextRequiredField(draft) === null;
}

/**
 * List every unfilled required field. Used by the [ACTIVE PLAN] block
 * to render the full checklist and by error messages on propose attempts.
 */
export function missingRequiredFields(draft) {
  if (!draft) return [...REQUIRED_FIELDS];
  const inputs = draft.user_inputs || {};
  return REQUIRED_FIELDS.filter((f) => !isFieldFilled(f, inputs));
}

/**
 * Get the card name to surface for a given field. Returns null when the
 * field has no corresponding intake card. Used by synthetic triggers.
 */
export function cardForNextField(draft) {
  const field = nextRequiredField(draft);
  if (!field) return null;
  return INTAKE_FIELDS[field]?.cardName || null;
}
