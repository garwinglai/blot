/**
 * Shared logic to generate and persist a creative batch for an approved plan.
 * Used by: plans/approve and propose_creative_batch tool.
 * Phase 4: Uses creativePlanFromPlaybook for deterministic pattern-driven generation.
 *
 * @param {Object} params
 * @param {Object} params.supabase
 * @param {string} params.userId
 * @param {string} params.planId
 * @param {Object|null} params.brandKit
 * @param {string} [params.awarenessOverride] - Schwartz awareness level from user selection
 * @returns {Promise<{ experiment_id: string, plan_id: string, creative_batch_summary: Object }|null>}
 */

import { generateCreativeBatch } from "./generateCreativeBatch";
import { creativePlanFromPlaybook } from "./creativePlanFromPlaybook";
import { toCreativeBatchSummary } from "./creativeBatchSchema";
import { buildBrandKit } from "@/lib/brand";
import { ANGLE_TYPES } from "@/lib/ads/angleTypes";
import { BLOT_TO_META } from "@/lib/ads/business/objectiveMapping";

const VALID_ANGLE_IDS = Object.keys(ANGLE_TYPES);

export async function runCreativeBatchForPlan({ supabase, userId, planId, brandKit, awarenessOverride, forcedAngle = null }) {

  const { data: plan, error: planErr } = await supabase
    .from("campaign_plans")
    .select("id, user_id, status, plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .single();

  if (planErr || !plan) return null;
  if (plan.status !== "approved") return null;

  const pd = plan.plan_data || {};
  const draft = {
    objective: BLOT_TO_META[pd.objective] || pd.objective || "OUTCOME_LEADS",
    campaign_name: pd.campaign_name || "Campaign",
    budget_total_cents: pd.budget_cents || 0,
    ad_sets: pd.ad_sets || [{ name: "Broad", targeting: {} }],
  };

  let kit = brandKit;
  if (!kit) kit = await buildBrandKit(supabase, userId);

  const creativePlan = creativePlanFromPlaybook(draft, kit, {
    awarenessOverride: awarenessOverride || undefined,
    // forcedAngle wins; otherwise fall back to historical winner from product_learnings
    suggestedAngle: forcedAngle || pd.suggested_angle || undefined,
  });
  const batch = await generateCreativeBatch({ draft, brandKit: kit, creativePlan });
  const angleId = VALID_ANGLE_IDS.includes(batch.angle_id) ? batch.angle_id : "benefit";

  const row = {
    user_id: userId,
    plan_id: plan.id,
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
    console.error("[runCreativeBatchForPlan]", insertErr);
    return null;
  }

  const summary = toCreativeBatchSummary(batch);
  const angleName = ANGLE_TYPES[angleId]?.name || angleId;

  return {
    experiment_id: inserted.id,
    plan_id: plan.id,
    angle_id: angleId,
    angle_name: angleName,
    creative_batch_summary: { ...summary, angle_name: angleName },
  };
}
