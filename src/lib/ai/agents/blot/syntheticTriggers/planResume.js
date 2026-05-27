/**
 * Synthetic trigger — "Resume planning" pill action.
 *
 * Phase 3 of the intake-conversation refactor: the re-surfacing prose is
 * now LLM-driven via runIntakeTurn (no more hard-coded INTRO_TEXT lookup
 * from surfaceNextCard). Loads strategist context up front so the LLM
 * can ground its lead-in in the actual product / budget / brand, then
 * delegates to runIntakeTurn to write the prose + surface the matching
 * intake card.
 *
 * Differences from planStart:
 *   - Does NOT apply prefills (working_draft already exists with user data)
 *   - Does NOT overwrite title
 *   - Resets detour_count to 0 so the "want to pause?" check-in clears
 *   - mode="next_step" (planStart uses "plan_start" + SetupCard)
 *
 * Mounted at POST /api/blot/plan/resume — non-streaming JSON endpoint.
 * runIntakeTurn called without a controller still persists + inserts
 * the assistant message; the client refetches to display the prose.
 * If/when the resume endpoint is converted to SSE, pass controller +
 * encoder through and the prose will stream live.
 */

import { resetDetourCount, nextIntakeCard } from "../stateHelpers";
import { runIntakeTurn } from "../intakeConversation";
import { loadStrategistContext } from "../../strategist/loadContext";
import { computeBudgetRecommendation } from "../../strategist/computeBudgetRecommendation";
import { computeBudgetStrategy } from "../../strategist/computeBudgetStrategy";
import { buildBrandKit } from "@/lib/brand";
import { buildBusinessProfile } from "@/lib/ads/business";

export async function runPlanResumeTrigger({
  supabase,
  userId,
  conversationId,
  conversation,
}) {
  const existing = conversation?.metadata?.working_draft || null;
  console.log("[blot:plan-resume] entry", {
    conversationId,
    userId,
    hasExistingDraft: !!existing,
    existingFields: existing ? Object.keys(existing.user_inputs || {}) : [],
    detourCount: existing?.detour_count || 0,
  });

  if (!existing) {
    console.warn("[blot:plan-resume] no_active_plan — caller decides surface");
    return { ok: false, error: "no_active_plan" };
  }

  const workingDraft = resetDetourCount(existing);

  // Load strategist context for LLM grounding. Same shape as planStart so
  // [PRODUCT IN FOCUS] / [BUSINESS CONTEXT] / [NEXT TOPIC] blocks render
  // with real product/brand/catalog data.
  //
  // brandKit + businessProfile must be passed explicitly — loadBusiness
  // (in tier1Loaders) is pure-synchronous and reads from these args.
  // Without them, business.name and business.industry come back null, and
  // downstream consumers (notably the LLM funnel estimator) decline with
  // "Insufficient product context (industry required)". planStart already
  // loads these in the chat route; planResume's API route did not, so the
  // load happens here. Kept inside the trigger (not the route) so any
  // future caller gets the same data.
  let contextSnapshot = null;
  try {
    const brandKit = await buildBrandKit(supabase, userId).catch((err) => {
      console.warn("[blot:plan-resume] buildBrandKit failed:", err?.message);
      return null;
    });
    const businessProfile = await buildBusinessProfile(supabase, userId, {
      brandKit,
      conversationMetadata: conversation?.metadata || {},
    }).catch((err) => {
      console.warn("[blot:plan-resume] buildBusinessProfile failed:", err?.message);
      return null;
    });

    // Hint mode: plan-resume always has a working_draft (that's why we're
    // resuming), so a chosen product is normally already set. Trim catalog
    // fetch to the chosen product + alternatives.
    const existingDraft = conversation?.metadata?.working_draft || null;
    const productIdHint = existingDraft?.user_inputs?.product_id_choice || null;
    const context = await loadStrategistContext({
      supabase,
      userId,
      conversationId,
      conversation,
      brandKit,
      businessProfile,
      mode: "plan",
      objective: "SALES",
      chosenProductIdHint: productIdHint,
    });
    contextSnapshot = context?.context_snapshot || null;
  } catch (err) {
    console.error("[blot:plan-resume] context_load_failed", { err: err.message });
    // Fall through with null contextSnapshot — the LLM still writes a
    // generic lead-in and the card still surfaces. Resume keeps working
    // even when the context pipeline misbehaves.
  }

  // When the next intake step is budget_intent, compute the budget
  // recommendation so the LLM can quote real numbers (recommended daily,
  // break-even, projected cost per customer). For other steps — including
  // the product_pricing virtual gate when economics are incomplete — the
  // rec is unnecessary and we save a roundtrip. Uses nextIntakeCard (not
  // nextRequiredField) so the product_pricing case routes here too.
  const nextField = nextIntakeCard(workingDraft, contextSnapshot);
  let budgetRec = null;
  let budgetStrategy = null;
  if (nextField === "budget_intent" && contextSnapshot) {
    try {
      budgetRec = await computeBudgetRecommendation({
        workingDraft,
        contextSnapshot,
        cache: conversation?.metadata?.strategist_cache || {},
        cacheUpdates: {},
        supabase,
        userId,
      });
    } catch (err) {
      console.warn("[blot:plan-resume] budget_rec_failed", { err: err.message });
    }
    // Derive strategy from the recommendation so the card's prefill carries
    // strategy.options (total → daily split), strategy.case (deadline_locked
    // disables duration), and strategy.recommended_duration_days. Mirrors
    // runBlot.js:412-417 + syntheticTrigger.js:198-205.
    if (budgetRec) {
      try {
        budgetStrategy = computeBudgetStrategy({
          workingDraft,
          contextSnapshot,
          budgetRecommendation: budgetRec,
          extracted: workingDraft?.user_inputs?.budget_extraction || null,
        });
      } catch (err) {
        console.warn("[blot:plan-resume] budget_strategy_failed", { err: err.message });
      }
    }
  }

  let turn;
  try {
    turn = await runIntakeTurn({
      supabase,
      userId,
      conversationId,
      conversation,
      workingDraft,
      contextSnapshot,
      mode: "next_step",
      budgetRec,
      budgetStrategy,
      assistantMessagePath: "blot_synthetic_plan_resume",
    });
  } catch (err) {
    console.error("[blot:plan-resume] run_intake_turn_failed", { err: err.message });
    return { ok: false, error: err.message || "intake_turn_failed" };
  }

  console.log("[blot:plan-resume] done", {
    conversationId,
    cardType: turn.intakeCardRequest?.card_type || null,
    isComplete: turn.isComplete,
    assistantMessageId: turn.assistantMessage?.id || null,
  });

  return {
    ok: true,
    workingDraft: turn.workingDraft,
    assistantMessage: turn.assistantMessage,
    cardType: turn.intakeCardRequest?.card_type || null,
    isComplete: turn.isComplete,
  };
}
