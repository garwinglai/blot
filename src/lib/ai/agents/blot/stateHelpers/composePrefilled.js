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
import { VALID_PRODUCT_TYPES } from "@/lib/ai/agents/strategist/resolvers";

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
 * True when a contextSnapshot product row has every economics field filled.
 * Operates on the NORMALIZED snapshot shape (margin_pct / landing_page_url) —
 * mirror of productEconomicsCompleteOnRow in intakeDispatch.js, which reads
 * raw DB column names. Both predicates must agree on "complete enough to
 * skip the pricing card" or the pill drifts out of sync with the gate in
 * resolvers.productEconomicsIncomplete.
 */
function snapshotProductEconomicsComplete(product) {
  if (!product) return false;
  if (!(product.price_cents != null && product.price_cents > 0)) return false;
  if (!(product.aov_cents != null && product.aov_cents > 0)) return false;
  if (!(product.margin_pct != null && product.margin_pct > 0)) return false;
  if (typeof product.landing_page_url !== "string" || product.landing_page_url.trim().length === 0) return false;
  if (typeof product.product_type !== "string" || !VALID_PRODUCT_TYPES.has(product.product_type)) return false;
  return true;
}

/**
 * Pure helper: compute the aov_acked_for_product patch when a just-picked
 * product is fully complete on the snapshot. Returns {} when the product
 * isn't found, isn't complete, or no productId was supplied — caller
 * spreads it unconditionally into the working_draft patch.
 *
 * Shared with the strategist's syntheticTrigger mention-prefill path so
 * every code surface that writes product_id_choice agrees on when to
 * stamp the pricing ack.
 */
export function ackPricingFromSnapshot(productId, contextSnapshot) {
  if (!productId || !contextSnapshot) return {};
  const products = contextSnapshot?.business?.products || [];
  const product = products.find(
    (p) => p.id === productId || p.shopify_product_id === productId,
  );
  if (!snapshotProductEconomicsComplete(product)) return {};
  return {
    aov_acked_for_product: { [String(productId)]: new Date().toISOString() },
  };
}

/**
 * Apply prefills to a working_draft. Only fills fields that are currently
 * unset — never overwrites a user-supplied value.
 *
 * Note: @-mention prefills are NOT tagged as prefilled. Mentioning a
 * product is an explicit user signal for THIS plan ("plan for this") —
 * it belongs in [USER CONFIRMED], not [DEFAULTS APPLIED]. Only saved
 * campaign_defaults (handled by applyDefaultsPrefill in planStart) get
 * tagged, because those are inferred from past sessions rather than
 * chosen for this one.
 *
 * When contextSnapshot is provided AND the @-mentioned product already
 * has complete economics on the catalog row, the pricing-card ack stamp
 * is included in the same patch. Without this, the PlanningPill's
 * "Product economics" row stays unchecked even though the pricing card
 * never surfaces (the resolver's productEconomicsIncomplete gate is
 * already closed for a complete product). Same auto-ack semantics as
 * handleProductPick / update_product_choice — every product_id_choice
 * write path now stamps the ack consistently.
 *
 * @param {Object} draft
 * @param {Object} context  — { brandKit, metaIntegration, mentions, contextSnapshot }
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

  let next = advanceWorkingDraft(draft, patch, { actor: "prefill" });

  // If we just prefilled product_id_choice AND the snapshot shows that
  // product's economics are complete, stamp the ack stamp directly into
  // user_inputs. NOT via advanceWorkingDraft's patch — that helper routes
  // keys through ALL_FIELDS (the INTAKE_FIELDS list), so anything not
  // listed there (aov_acked_for_product among them) would land at the
  // top level of working_draft instead of inside user_inputs, and the
  // PlanningPill would never see it.
  if (patch.product_id_choice && context.contextSnapshot) {
    const ack = ackPricingFromSnapshot(patch.product_id_choice, context.contextSnapshot);
    if (ack.aov_acked_for_product) {
      next = {
        ...next,
        user_inputs: {
          ...(next.user_inputs || {}),
          aov_acked_for_product: {
            ...((next.user_inputs && next.user_inputs.aov_acked_for_product) || {}),
            ...ack.aov_acked_for_product,
          },
        },
      };
    }
  }

  return next;
}

/**
 * Append field keys to working_draft.prefilled_fields, deduplicating.
 * Pure: returns new draft. Exported so applyDefaultsPrefill (in planStart)
 * and any future prefill writer can share the same tagging logic.
 */
export function tagPrefilledFields(draft, fieldKeys) {
  if (!draft || !Array.isArray(fieldKeys) || fieldKeys.length === 0) return draft;
  const existing = Array.isArray(draft.prefilled_fields) ? draft.prefilled_fields : [];
  const merged = Array.from(new Set([...existing, ...fieldKeys]));
  return { ...draft, prefilled_fields: merged };
}

/**
 * Remove field keys from working_draft.prefilled_fields. Called by
 * intakeDispatch when the user submits a card → the field becomes
 * user-confirmed and should move out of the [DEFAULTS APPLIED] block.
 */
export function untagPrefilledFields(draft, fieldKeys) {
  if (!draft || !Array.isArray(fieldKeys) || fieldKeys.length === 0) return draft;
  const existing = Array.isArray(draft.prefilled_fields) ? draft.prefilled_fields : [];
  if (existing.length === 0) return draft;
  const removeSet = new Set(fieldKeys);
  const filtered = existing.filter((f) => !removeSet.has(f));
  if (filtered.length === existing.length) return draft;
  return { ...draft, prefilled_fields: filtered };
}
