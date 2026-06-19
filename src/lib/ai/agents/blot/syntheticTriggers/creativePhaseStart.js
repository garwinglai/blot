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
import { PHASE_STATUSES, defaultHardGaps, closeHardGap, HARD_GAP_IDS } from "../creativePhase/phaseState";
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
  // Wizard collapse (§4.5): the plan is a single live panel that stays "draft"
  // until push. The creative phase starts from draft now — no separate approve
  // step gates it. Only a pushed (terminal) plan can't enter creative editing.
  if (auth.plan.status === "pushed") {
    return { ok: false, error: "plan_already_pushed" };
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
    intended_ads_per_angle: reconciliation.intended_ads_per_angle,
  });

  // Seed hard_gaps only on the first entry — never reopen if user has
  // already confirmed angles in a prior session.
  //
  // The plan committed the AD count, so we pre-close the counts gate and seed
  // confirmed_counts.ad_count. The ANGLE count is NOT pre-confirmed — Blot
  // decides it during the creative conversation (from the budget + ad count +
  // signal facts) and lock_creative_angles writes it back. The one remaining
  // gate is angles_confirmed, which lock_creative_angles closes.
  const { phase: existing } = await readPhaseStateOnly(supabase, userId, planId);
  const hasSeededGaps = Array.isArray(existing.hard_gaps) && existing.hard_gaps.length > 0;
  const patch = {
    status: PHASE_STATUSES.DISCUSSING,
    reconciliation,
  };
  if (!hasSeededGaps) {
    patch.hard_gaps = closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED);
    if (reconciliation.intended_ad_count) {
      patch.confirmed_counts = { ad_count: reconciliation.intended_ad_count };
    }
  }
  await patchPhaseState(supabase, userId, planId, patch);
  console.log("[creativePhase:start] phase_state initialized", {
    plan_id: planId,
    status: PHASE_STATUSES.DISCUSSING,
    seeded_hard_gaps: !hasSeededGaps,
    pre_confirmed_counts: patch.confirmed_counts || null,
    open_gaps: (patch.hard_gaps || existing.hard_gaps || [])
      .filter((g) => g.status !== "closed").map((g) => g.id),
  });

  const directive = "Let's build the ads.";
  console.log("[creativePhase:start] directive built", {
    plan_id: planId, directive,
  });

  return { ok: true, directive, reconciliation };
}

async function computeReconciliation(_supabase, _userId, plan) {
  const planData = plan.plan_data || {};
  // The plan commits ONLY the ad count. The angle count is NOT decided at plan
  // time — the creative phase decides it from the budget + ad count + signal
  // facts (which the prompt reads from creative_capacity via summarisePlanForBlock),
  // then lock_creative_angles writes it back. So reconciliation carries the ad
  // count (pre-confirmed) and the sub-threshold flag; angle intent is null by
  // design. angleCount here is only non-zero on a re-entry after the angles
  // were already locked.
  const { adCount, angleCount } = getAdAndAngleCounts(planData);

  // Sub-threshold = the budget can't push an ad set to ~50 events/week, so the
  // creative phase should test one angle's execution, not a multi-angle read.
  const subThreshold = planData?.creative_capacity?.clears_learning_phase === false;

  return {
    intended_ad_count: adCount > 0 ? adCount : null,
    // Non-null only after angles were already locked (re-entry).
    intended_angle_count: angleCount > 0 ? angleCount : null,
    sub_threshold: subThreshold,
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

