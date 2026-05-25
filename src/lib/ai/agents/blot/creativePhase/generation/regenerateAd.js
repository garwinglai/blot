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

  if (!locked.hook) { next = applyRowUpdate(next, "hook", generated.hook); updated.push("hook"); }
  if (!locked.cta) { next = applyRowUpdate(next, "cta", generated.cta); updated.push("cta"); }
  if (!locked.copy) {
    const newCopy = {
      primary_texts: (generated.primary_texts || []).map((text) => ({ text, length: text.length })),
      headlines: [{ text: generated.headline, length: generated.headline.length }],
      descriptions: generated.description ? [{ text: generated.description, length: generated.description.length }] : [],
    };
    next = applyRowUpdate(next, "copy", newCopy);
    updated.push("copy");
  }

  const merged = creatives.map((c) => (c.ad_index === creative.ad_index ? next : c));
  await writeDraft(supabase, userId, plan.id, merged, locked_state);

  if (emitSSE) {
    emitSSE({ type: "creative_regenerated", ad_index: creative.ad_index, updated_fields: updated });
  }
  return { updated_fields: updated };
}
