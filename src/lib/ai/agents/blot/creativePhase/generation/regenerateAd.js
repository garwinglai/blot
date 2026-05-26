/**
 * regenerateAd — single-ad regeneration that preserves locked fields.
 *
 * Called by the regenerate_single_ad tool. Loads full creative-phase context,
 * runs generateSingleAd, and patches only unlocked fields back into the
 * draft. Returns the list of fields actually updated.
 */

import { applyRowUpdate } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateSingleAd } from "./generateSingleAd";
import { loadDraft, writeDraft } from "../tools/sharedHelpers";

export async function regenerateAd({ supabase, userId, plan, creative, locked = {}, reason, emitSSE }) {
  const brandKit = await buildBrandKit(supabase, userId);
  const productId = plan?.plan_data?.product?.id || null;
  const product = productId ? plan.plan_data.product : null;

  const ctx = await buildCreativePhaseContext({
    supabase, userId, brandKit, plan, product, proposed: null,
  });

  const angle = creative.angle || { label: "Unspecified", awareness_level: undefined };
  const regenAngle = { ...angle, rationale: reason };

  const generated = await generateSingleAd({
    ctx, angle: regenAngle, adIndex: creative.ad_index, priorAdsInAngle: [],
  });

  const { creatives, locked_state } = await loadDraft(supabase, userId, plan.id);
  let next = { ...creative };
  const updated = [];

  // Single-field output. Direct write per field. primary_text_short goes
  // to primary_texts[1] as the second Meta body candidate.
  const headline = generated.headline || "";
  const primaryText = generated.primary_text || "";
  const primaryTextShort = generated.primary_text_short || "";
  const description = generated.description || "";
  const cta = generated.cta || null;

  if (!locked.cta && cta) { next = applyRowUpdate(next, "cta", cta); updated.push("cta"); }
  if (!locked.copy) {
    const primaryTexts = [];
    if (primaryText) primaryTexts.push({ text: primaryText, length: primaryText.length });
    if (primaryTextShort) primaryTexts.push({ text: primaryTextShort, length: primaryTextShort.length });
    const newCopy = {
      primary_texts: primaryTexts,
      headlines: headline ? [{ text: headline, length: headline.length }] : [],
      descriptions: description ? [{ text: description, length: description.length }] : [],
    };
    next = applyRowUpdate(next, "copy", newCopy);
    // Preserve slot structure on full-ad regen — same shape runBatch persists.
    next.primary_text_breakdown = Array.isArray(generated.primary_text_breakdown)
      ? generated.primary_text_breakdown : null;
    next.framework_id = generated.framework_id || null;
    updated.push("copy");
  }

  // Clear stale variants pool + legacy hook field from prior generations.
  next.variants = null;
  next.hook = null;

  const merged = creatives.map((c) => (c.ad_index === creative.ad_index ? next : c));
  await writeDraft(supabase, userId, plan.id, merged, locked_state);

  if (emitSSE) {
    emitSSE({ type: "creative_regenerated", ad_index: creative.ad_index, updated_fields: updated });
  }
  return { updated_fields: updated };
}
