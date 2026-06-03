/**
 * Compute the next intake field that needs filling, or null if intake is
 * complete. Pure. Used by:
 *   - [ACTIVE PLAN] block render (tells the LLM what to ask next)
 *   - propose_plan_document server gate (returns missing_field error)
 *   - synthetic triggers (auto-surface next card after intake-submit)
 */

import { REQUIRED_FIELDS, INTAKE_FIELDS, isFieldFilled } from "./fields";
import { productEconomicsIncomplete } from "../../strategist/resolvers";
import { effectiveLeadValueCents } from "../../strategist/campaignMode";

// Lead-gen campaigns swap the product gate for a lead-value gate. The signal is
// the explicit user_inputs.campaign_mode (set by extract_lead_economics) — kept
// out of the static INTAKE_FIELDS schema so the pill checklist + prompt
// provenance stay product-shaped; the branch lives in these functions instead.
const LEAD_VALUE_FIELD = "lead_value";
const isLeadGen = (inputs) => inputs?.campaign_mode === "lead_gen";

/** Lead economics complete = lead value (deal × close, or direct) AND margin known. */
function leadEconomicsComplete(inputs) {
  return (
    effectiveLeadValueCents({ user_inputs: inputs }) != null &&
    inputs?.margin_override_pct != null
  );
}

/** Walk REQUIRED_FIELDS, skipping product_id_choice (no product in lead-gen). */
function nextSharedRequiredField(inputs) {
  for (const field of REQUIRED_FIELDS) {
    if (field === "product_id_choice") continue;
    if (!isFieldFilled(field, inputs)) return field;
  }
  return null;
}

/**
 * Pure schema walk. Returns the first REQUIRED_FIELDS key whose isFilled
 * predicate is false, or null when all are filled.
 *
 * Does NOT consider the product_pricing virtual gate — product_pricing writes
 * to the products table, not user_inputs, so it isn't in REQUIRED_FIELDS and
 * this function cannot return it. Callers that need the full intake gate
 * (deterministic runtime path) should use `nextIntakeCard` and pass
 * `contextSnapshot`. Callers consumed by the strategist LLM path
 * (activePlan.js) can keep calling this because the LLM sees missing
 * economics through gapClassifier's [GAPS] block instead.
 *
 * @param {Object|null} draft
 * @returns {string|null} field key (e.g. "customer_list_choice") or null when complete
 */
export function nextRequiredField(draft) {
  if (!draft) return REQUIRED_FIELDS[0];
  const inputs = draft.user_inputs || {};
  if (isLeadGen(inputs)) {
    if (!leadEconomicsComplete(inputs)) return LEAD_VALUE_FIELD;
    return nextSharedRequiredField(inputs);
  }
  for (const field of REQUIRED_FIELDS) {
    if (!isFieldFilled(field, inputs)) return field;
  }
  return null;
}

/**
 * Full intake gate. Like nextRequiredField, but with one virtual gate inserted
 * after product_id_choice is filled: if the chosen product is missing any of
 * the five economics fields (aov, price, margin, landing_page_url, type) and
 * the user hasn't acked the pricing card for this product in this
 * conversation, return the virtual key "product_pricing" so the deterministic
 * intake runtime surfaces the pricing card before walking the rest of
 * REQUIRED_FIELDS.
 *
 * When contextSnapshot is omitted, falls back to nextRequiredField — the
 * virtual gate is silently skipped. That's the right behavior for callers
 * that don't have a snapshot loaded (the strategist LLM path's [ACTIVE PLAN]
 * block), where the LLM gets missing-economics info from gapClassifier
 * instead of this function.
 *
 * @param {Object|null} draft
 * @param {Object} [contextSnapshot] — required to activate the economics gate
 * @returns {string|null} field key OR "product_pricing" OR null
 */
export function nextIntakeCard(draft, contextSnapshot) {
  if (!draft) return REQUIRED_FIELDS[0];
  const inputs = draft.user_inputs || {};
  // Lead-gen: no product pick + no product_pricing card. Lead economics are
  // gathered conversationally (no card), so just walk the required fields.
  if (isLeadGen(inputs)) return nextRequiredField(draft);
  // Product pick is upstream of everything else — must be set before the
  // economics gate can resolve a product row.
  if (!isFieldFilled("product_id_choice", inputs)) return "product_id_choice";
  if (productEconomicsIncomplete(draft, contextSnapshot)) return "product_pricing";
  return nextRequiredField(draft);
}

/**
 * Returns true when every required field is set. Used to gate
 * propose_plan_document — if the LLM tries to propose early, the server
 * handler rejects with missing_field and the LLM re-surfaces the card.
 *
 * When `contextSnapshot` is provided, also returns false when product
 * economics are incomplete (the virtual gate). When omitted, behaves as
 * before — purely a REQUIRED_FIELDS check.
 */
export function isIntakeComplete(draft, contextSnapshot) {
  if (nextRequiredField(draft) !== null) return false;
  if (contextSnapshot && productEconomicsIncomplete(draft, contextSnapshot)) return false;
  return true;
}

/**
 * List every unfilled required field. Used by the [ACTIVE PLAN] block
 * to render the full checklist and by error messages on propose attempts.
 */
export function missingRequiredFields(draft) {
  if (!draft) return [...REQUIRED_FIELDS];
  const inputs = draft.user_inputs || {};
  if (isLeadGen(inputs)) {
    const missing = [];
    if (!leadEconomicsComplete(inputs)) missing.push(LEAD_VALUE_FIELD);
    for (const f of REQUIRED_FIELDS) {
      if (f === "product_id_choice") continue;
      if (!isFieldFilled(f, inputs)) missing.push(f);
    }
    return missing;
  }
  return REQUIRED_FIELDS.filter((f) => !isFieldFilled(f, inputs));
}

/**
 * Get the card name to surface for a given field. Returns null when the
 * field has no corresponding intake card. Used by synthetic triggers.
 *
 * Schema walk only — does not consider the product_pricing virtual gate.
 * Use `cardForNextIntakeCard` when you have a contextSnapshot and want the
 * pricing card surfaced when economics are missing.
 */
export function cardForNextField(draft) {
  const field = nextRequiredField(draft);
  if (!field) return null;
  return INTAKE_FIELDS[field]?.cardName || null;
}

/**
 * Get the card name to surface for the next intake step, including the
 * product_pricing virtual gate. Mirrors cardForNextField but routes through
 * nextIntakeCard so missing economics surface their card.
 *
 * @param {Object|null} draft
 * @param {Object} [contextSnapshot]
 * @returns {string|null}
 */
export function cardForNextIntakeCard(draft, contextSnapshot) {
  const field = nextIntakeCard(draft, contextSnapshot);
  if (!field) return null;
  // Virtual gate — no INTAKE_FIELDS entry; map directly to the card_type the
  // pricing card was registered under in src/lib/strategist/intakeDispatch.js.
  if (field === "product_pricing") return "product_pricing";
  return INTAKE_FIELDS[field]?.cardName || null;
}
