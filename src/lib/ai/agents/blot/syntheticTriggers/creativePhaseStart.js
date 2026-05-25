/**
 * Synthetic trigger — creative phase entry.
 *
 * Fires when user clicks Approve Plan and lands on the Creatives tab.
 *
 * This trigger:
 *   1. Verifies plan + ownership
 *   2. Initializes phase_state with status="discussing", seeded hard_gaps
 *      (ad_count_confirmed + angles_confirmed both open), and pre-computed
 *      reconciliation stored on state (so the [CREATIVE PHASE] system block
 *      and tools share the same ground truth without re-derivation)
 *   3. Returns a short directive ("Let's generate the plan.") — caller
 *      dispatches it through `blot:auto-send` so it inserts via the same
 *      path as user-typed messages
 *
 * The structured reconciliation lives on phase_state (not in the message
 * body) — keeps the chat transcript clean, lets Blot pull numbers from
 * system context, and survives across turns/refresh.
 *
 * Idempotent on re-fire: seeds gaps only when phase_state is fresh (no
 * hard_gaps array yet), so re-approving a plan doesn't reopen closed gaps.
 */

import { verifyPlan, patchPhaseState, readPhaseStateOnly } from "../creativePhase/tools/sharedHelpers";
import { PHASE_STATUSES, defaultHardGaps } from "../creativePhase/phaseState";
import { computeLearningTimeline } from "../creativePhase/budgetMath";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

export async function runCreativePhaseStartTrigger({
  supabase,
  userId,
  planId,
}) {
  const auth = await verifyPlan(supabase, userId, planId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }
  if (auth.plan.status !== "approved" && auth.plan.status !== "creatives_approved") {
    return { ok: false, error: "plan_not_in_creative_phase" };
  }

  // Pin the hosting conversation to the campaign. Without this,
  // conversation.metadata.campaign_id is null and the chat-stream route's
  // loadCreativePhaseContext call short-circuits — Blot then responds in
  // plan-emit mode instead of creative-phase mode. The pin is the
  // load-bearing edge between "plan done" and "creative phase active".
  await pinConversationToCampaign(supabase, userId, planId);

  const reconciliation = await computeReconciliation(supabase, userId, auth.plan);
  console.log("[creativePhase:start] reconciliation", {
    plan_id: planId,
    intended_ad_count: reconciliation.intended_ad_count,
    intended_angle_count: reconciliation.intended_angle_count,
    plan_asset_count: reconciliation.plan_asset_count,
    total_asset_count: reconciliation.total_asset_count,
    has_assets: reconciliation.has_assets,
    budget_math_status: reconciliation.budget_math?.status || null,
    budget_max_ads_for_30d: reconciliation.budget_math?.max_ads_for_30d || null,
  });

  // Seed hard_gaps only on the first entry — never reopen if user has
  // already confirmed count/angles in a prior session.
  const { phase: existing } = await readPhaseStateOnly(supabase, userId, planId);
  const hasSeededGaps = Array.isArray(existing.hard_gaps) && existing.hard_gaps.length > 0;
  const patch = {
    status: PHASE_STATUSES.DISCUSSING,
    reconciliation,
  };
  if (!hasSeededGaps) {
    patch.hard_gaps = defaultHardGaps();
  }
  await patchPhaseState(supabase, userId, planId, patch);
  console.log("[creativePhase:start] phase_state initialized", {
    plan_id: planId,
    status: PHASE_STATUSES.DISCUSSING,
    seeded_hard_gaps: !hasSeededGaps,
    open_gaps: (patch.hard_gaps || existing.hard_gaps || [])
      .filter((g) => g.status !== "closed").map((g) => g.id),
  });

  const directive = "Let's build the ads.";
  console.log("[creativePhase:start] directive built", {
    plan_id: planId, directive,
  });

  return { ok: true, directive, reconciliation };
}

async function computeReconciliation(supabase, userId, plan) {
  const planData = plan.plan_data || {};
  // Canonical derivation — same helper PlanBriefV5, CreativeTab, and the
  // [CREATIVE PHASE] system block use. Reads v5 test_structure first,
  // falls back to v4 creative_capacity. Previously this function read
  // unsupported root-level keys (planData.angles_planned) and silently
  // returned null, leaving Blot to invent numbers from plan_summary —
  // a source that drifted from the editor and confused users.
  const { adCount, angleCount } = getAdAndAngleCounts(planData);
  const intendedAdCount = adCount > 0 ? adCount : null;
  const intendedAngleCount = angleCount > 0 ? angleCount : null;

  const planAssetIds = Array.isArray(planData.asset_ids) ? planData.asset_ids : [];
  const { count: planAssetCount } = planAssetIds.length > 0
    ? await supabase.from("assets").select("id", { count: "exact", head: true })
        .eq("user_id", userId).in("id", planAssetIds)
    : { count: 0 };
  const { count: totalAssetCount } = await supabase.from("assets")
    .select("id", { count: "exact", head: true }).eq("user_id", userId);

  const dailyBudgetCents = planData.daily_budget_cents
    ?? planData.budget_cents
    ?? planData.economics?.daily_budget_cents
    ?? null;
  const targetCpaCents = planData.target_cpa_cents
    ?? planData.economics?.target_cpa_cents
    ?? null;
  const budgetMath = (dailyBudgetCents && targetCpaCents && intendedAdCount)
    ? computeLearningTimeline({
        ad_count: intendedAdCount,
        daily_budget_cents: dailyBudgetCents,
        target_cpa_cents: targetCpaCents,
      })
    : null;

  return {
    intended_ad_count: intendedAdCount,
    intended_angle_count: intendedAngleCount,
    plan_asset_count: planAssetCount || 0,
    total_asset_count: totalAssetCount || 0,
    has_assets: (totalAssetCount || 0) > 0,
    budget_math: budgetMath,
  };
}

/**
 * Pin the hosting conversation to the campaign by writing campaign_id (and
 * type:"campaign") onto conversations.metadata. This is what makes the
 * chat-stream route resolve campaignId and call loadCreativePhaseContext,
 * which emits the [CREATIVE PHASE] system block on subsequent turns.
 *
 * Idempotent — if the pin already matches, no write happens. We never
 * overwrite a pin to a different campaign (defensive: prevents a stray
 * approve from rerouting an active conversation).
 */
async function pinConversationToCampaign(supabase, userId, planId) {
  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("conversation_id, campaign_entity_id")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!plan?.conversation_id || !plan?.campaign_entity_id) {
    console.warn("[creativePhase:start] cannot pin — missing conversation_id or campaign_entity_id", {
      plan_id: planId,
      has_conv: !!plan?.conversation_id,
      has_entity: !!plan?.campaign_entity_id,
    });
    return;
  }

  const { data: conv } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", plan.conversation_id)
    .eq("user_id", userId)
    .maybeSingle();

  const existingPin = conv?.metadata?.campaign_id || null;
  if (existingPin === plan.campaign_entity_id) {
    console.log("[creativePhase:start] conversation already pinned, no-op", {
      conversation_id: plan.conversation_id,
      campaign_id: plan.campaign_entity_id,
    });
    return;
  }
  if (existingPin && existingPin !== plan.campaign_entity_id) {
    console.warn("[creativePhase:start] conversation already pinned to a different campaign — refusing to overwrite", {
      conversation_id: plan.conversation_id,
      existing_pin: existingPin,
      attempted_pin: plan.campaign_entity_id,
    });
    return;
  }

  const nextMetadata = {
    ...(conv?.metadata || {}),
    type: "campaign",
    campaign_id: plan.campaign_entity_id,
  };
  const { error } = await supabase
    .from("conversations")
    .update({ metadata: nextMetadata })
    .eq("id", plan.conversation_id)
    .eq("user_id", userId);
  if (error) {
    console.warn("[creativePhase:start] conversation pin failed", {
      conversation_id: plan.conversation_id, error: error.message,
    });
    return;
  }
  console.log("[creativePhase:start] conversation pinned to campaign", {
    conversation_id: plan.conversation_id,
    campaign_id: plan.campaign_entity_id,
  });
}

