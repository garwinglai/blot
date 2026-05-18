/**
 * Auto-prefill intake fields from sources outside the user message:
 *   - brandKit  → geo (if shop_country exists)
 *   - brandKit  → pixel (if Meta pixel attached)
 *   - mentions  → product (if user @-mentioned exactly one product)
 *
 * Pure. Called by the synthetic trigger that creates a working_draft
 * from a button click — gives the user a head start so they don't have
 * to answer questions Blot already knows the answer to.
 */

import { advanceWorkingDraft } from "./advanceWorkingDraft";
import { INTAKE_FIELDS } from "./fields";

function pickFromBrandKit(brandKit) {
  if (!brandKit) return {};
  const out = {};
  // Geo: prefer explicit shop_country, fall back to industry-derived US default
  // only when the kit clearly indicates US (not a hard heuristic — leave geo
  // unprefilled when ambiguous).
  if (brandKit.shop_country) {
    out.geo_choice = { country: brandKit.shop_country, source: "brand_kit" };
  }
  return out;
}

function pickFromMetaIntegration(metaIntegration) {
  if (!metaIntegration?.metadata?.pixel_id) return {};
  return {
    pixel_choice: {
      pixel_id: metaIntegration.metadata.pixel_id,
      source: "meta_integration",
    },
  };
}

function pickFromMentions(mentions) {
  const products = mentions?.products || [];
  if (products.length !== 1) return {}; // ambiguous — let the user pick explicitly
  const p = products[0];
  return {
    product_id_choice: {
      product_id: p.id,
      title: p.title,
      source: "mention",
    },
  };
}

/**
 * Apply prefills to a working_draft. Only fills prefillable fields that are
 * currently unset — never overwrites a user-supplied value.
 *
 * @param {Object} draft
 * @param {Object} context  — { brandKit, metaIntegration, mentions }
 * @returns {Object} new working_draft
 */
export function composePrefilled(draft, context = {}) {
  const candidates = {
    ...pickFromBrandKit(context.brandKit),
    ...pickFromMetaIntegration(context.metaIntegration),
    ...pickFromMentions(context.mentions),
  };

  const inputs = draft?.user_inputs || {};
  const patch = {};
  for (const [field, value] of Object.entries(candidates)) {
    if (!INTAKE_FIELDS[field]?.prefillable) continue;
    if (inputs[field] != null && inputs[field] !== "") continue;
    patch[field] = value;
  }

  if (Object.keys(patch).length === 0) return draft || advanceWorkingDraft(null, {});
  return advanceWorkingDraft(draft, patch, { actor: "prefill" });
}
