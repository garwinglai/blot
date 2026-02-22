/**
 * Shared logic to generate and persist a creative batch for a confirmed draft.
 * Used by: campaign-drafts/confirm (auto-trigger) and propose_creative_batch tool.
 * Phase 4: Uses creativePlanFromPlaybook for deterministic pattern-driven generation.
 *
 * @param {Object} params
 * @param {Object} params.supabase
 * @param {string} params.userId
 * @param {string} params.draftId
 * @param {Object|null} params.brandKit
 * @param {string} [params.awarenessOverride] - Schwartz awareness level from user selection
 * @returns {Promise<{ experiment_id: string, creative_batch_summary: Object }|null>}
 */

import { generateCreativeBatch } from "./generateCreativeBatch";
import { creativePlanFromPlaybook } from "./creativePlanFromPlaybook";
import { toCreativeBatchSummary } from "./creativeBatchSchema";
import { buildBrandKit } from "@/lib/brand";
import { ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";

const VALID_ANGLE_IDS = Object.keys(ANGLE_TYPES);

export async function runCreativeBatchForDraft({ supabase, userId, draftId, brandKit, awarenessOverride }) {

  const { data: draft, error: draftErr } = await supabase
    .from("campaign_drafts")
    .select("id, user_id, status, objective, campaign_name, ad_sets, budget_total_cents")
    .eq("id", draftId)
    .eq("user_id", userId)
    .single();

  if (draftErr || !draft) return null;
  if (draft.status !== "confirm") return null;

  let kit = brandKit;
  if (!kit) kit = await buildBrandKit(supabase, userId);

  const creativePlan = creativePlanFromPlaybook(draft, kit, { awarenessOverride: awarenessOverride || undefined });
  const batch = await generateCreativeBatch({ draft, brandKit: kit, creativePlan });
  const angleId = VALID_ANGLE_IDS.includes(batch.angle_id) ? batch.angle_id : "benefit";

  const row = {
    user_id: userId,
    draft_id: draft.id,
    angle_id: angleId,
    persona_inferred: batch.persona_inferred || null,
    hooks: batch.hooks || [],
    headlines: batch.headlines || [],
    primary_text: batch.primary_text || [],
    ctas: batch.ctas || [],
    creative_direction_notes: batch.creative_direction_notes || null,
    brand_tone_score: batch.brand_tone_score != null ? Number(batch.brand_tone_score) : null,
    status: "proposed",
  };

  const { data: inserted, error: insertErr } = await supabase
    .from("creative_experiments")
    .insert(row)
    .select("id")
    .single();

  if (insertErr) {
    console.error("[runCreativeBatchForDraft]", insertErr);
    return null;
  }

  const summary = toCreativeBatchSummary(batch);
  const angleName = ANGLE_TYPES[angleId]?.name || angleId;

  return {
    experiment_id: inserted.id,
    draft_id: draft.id,
    creative_batch_summary: { ...summary, angle_name: angleName },
  };
}
