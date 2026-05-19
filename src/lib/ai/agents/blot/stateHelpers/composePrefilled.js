/**
 * Auto-prefill intake fields from sources outside the user message.
 *
 * Conservative on purpose: only prefills when there's a clear, unambiguous
 * value AND the field's expected shape is trivial. The strategist's
 * intake-submit endpoint is the source of truth for non-trivial shapes
 * (budget_intent, geo_intent — these have nested validation we don't
 * want to replicate here). Prefilling those with the wrong shape would
 * mark the pill as "filled" but leave the strategist with garbage data.
 *
 * Current prefills:
 *   - mentions.products with exactly 1 product → product_id_choice
 *
 * Future prefills (deferred — need shape verification against intake-submit):
 *   - brandKit.shop_country → geo_intent
 *   - metaIntegration.metadata.pixel_id → pixel_id_choice
 */

import { advanceWorkingDraft } from "./advanceWorkingDraft";

function pickFromMentions(mentions) {
  const products = mentions?.products || [];
  if (products.length !== 1) return {};
  // resolveMentionsFromText hands us bare id strings, but older callers
  // (annotation-driven plan-intent suggestion) may still pass {id,...} objects.
  // Support both — anything else is a no-op.
  const first = products[0];
  const id = typeof first === "string" ? first : first?.id;
  if (!id) return {};
  return { product_id_choice: id };
}

/**
 * Apply prefills to a working_draft. Only fills fields that are currently
 * unset — never overwrites a user-supplied value.
 *
 * @param {Object} draft
 * @param {Object} context  — { brandKit, metaIntegration, mentions }
 * @returns {Object} new working_draft
 */
export function composePrefilled(draft, context = {}) {
  const candidates = pickFromMentions(context.mentions);

  const inputs = draft?.user_inputs || {};
  const patch = {};
  for (const [field, value] of Object.entries(candidates)) {
    if (inputs[field] != null && inputs[field] !== "") continue;
    patch[field] = value;
  }

  if (Object.keys(patch).length === 0) return draft || advanceWorkingDraft(null, {});
  return advanceWorkingDraft(draft, patch, { actor: "prefill" });
}
