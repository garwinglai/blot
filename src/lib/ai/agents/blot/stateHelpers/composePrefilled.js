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
import { isAdaptiveStrategistEnabled } from "@/lib/ai/agents/strategist/adaptiveStrategist/flag";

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

// Hard cap on accumulated asset_ids to keep the working_draft JSONB lean.
// 20 is well above what any real plan chat will reference — going higher
// would just bloat the metadata column without helping the creative phase.
const MAX_ASSET_IDS = 20;

/**
 * Normalize the wire shape of mentions.assets into a clean string[] of UUIDs.
 *
 * resolveMentionsFromText (client) hands us bare id strings; older annotation-
 * driven callers may pass `{ id, ... }` objects. Tolerate both. Drop anything
 * that isn't a non-empty string after normalization — we'd rather lose a
 * malformed mention than persist garbage into working_draft.
 */
export function normalizeAssetMentions(rawMentions) {
  const list = Array.isArray(rawMentions) ? rawMentions : [];
  const ids = [];
  for (const item of list) {
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id === "string" && id.trim().length > 0) ids.push(id.trim());
  }
  return ids;
}

/**
 * Merge new asset mentions into an existing asset_ids array. Pure — returns
 * a new array or the existing one when nothing changed (caller can use
 * referential equality to skip a write).
 *
 * Dedupes, preserves order of first appearance, and caps at MAX_ASSET_IDS
 * to keep the metadata JSONB lean. New mentions appended at the end (most
 * recent intent last).
 *
 * @param {string[]|undefined} existing  — current working_draft asset_ids
 * @param {Array<string|{id:string}>} newRaw  — raw mentions.assets shape
 * @returns {{ merged: string[], changed: boolean }}
 */
export function mergeAssetMentions(existing, newRaw) {
  const current = Array.isArray(existing) ? existing.filter((id) => typeof id === "string" && id) : [];
  const incoming = normalizeAssetMentions(newRaw);
  if (incoming.length === 0) return { merged: current, changed: false };

  const seen = new Set(current);
  const next = [...current];
  let added = 0;
  for (const id of incoming) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
    added += 1;
  }
  if (added === 0) return { merged: current, changed: false };
  const capped = next.length > MAX_ASSET_IDS ? next.slice(next.length - MAX_ASSET_IDS) : next;
  return { merged: capped, changed: true };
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

  // Accumulate any #-mentioned assets from this turn. Always merge against
  // existing (don't gate on patch emptiness) — assets shared without a
  // product mention still belong on the working_draft so the creative phase
  // sees them.
  const { merged: mergedAssets, changed: assetsChanged } = mergeAssetMentions(
    inputs.asset_ids,
    context.mentions?.assets,
  );
  if (assetsChanged) patch.asset_ids = mergedAssets;

  // Lead-gen inference: a business with no products in its catalog is running a
  // lead-gen campaign, not a product-sales one. Seed campaign_mode so both
  // inputs-only gap systems (gapClassifier + the required-fields gate) branch
  // consistently from one signal. Only seed when unset (explicit user choice or
  // extract_lead_economics always wins). Flag-gated: the deterministic
  // articulation is SALES-locked, so the lead-gen path only makes sense when the
  // Adaptive Strategist (which builds LEADS) is on — flag OFF leaves a
  // no-products business on the product path exactly as before.
  const products = context.contextSnapshot?.business?.products || [];
  const seedLeadGen =
    isAdaptiveStrategistEnabled() && inputs.campaign_mode == null && products.length === 0;

  if (Object.keys(patch).length === 0 && !seedLeadGen) return draft || advanceWorkingDraft(null, {});

  let next = advanceWorkingDraft(draft, patch, { actor: "prefill" });

  // campaign_mode isn't an INTAKE_FIELDS key, so set it straight into
  // user_inputs (advanceWorkingDraft routes patch keys through ALL_FIELDS and
  // would otherwise drop it at the top level — same reason as the ack stamp below).
  if (seedLeadGen) {
    next = {
      ...next,
      user_inputs: { ...(next.user_inputs || {}), campaign_mode: "lead_gen" },
    };
  }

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
