/**
 * Synthetic-trigger handler — deterministic non-LLM strategist path.
 *
 * Fires on /api/chat/stream when the user message is a synthetic
 * receipt from /api/strategist/intake-submit (frontend signals via
 * `source: "intake-submit"` + `card_type` in the request body).
 *
 * Why this exists:
 *   The intake-submit endpoint already has perfect knowledge of what the
 *   user did and the resulting state. Routing its synthetic trigger message
 *   through the conversational LLM made the LLM re-derive that state from
 *   a string pattern, reflexively call inappropriate tools, stall, and
 *   surface "I hit a snag" / loop the budget card / re-articulate
 *   already-acknowledged warnings. ~12 prompt patches and fallback branches
 *   were added to negotiate with the LLM about which tool not to call.
 *
 *   This handler skips the LLM entirely. It reuses every state-computation
 *   module the LLM path uses (loadStrategistContext, computeBudgetRecommendation,
 *   classifyGaps, resolveSac, computeDecisionContext, proposePlanWithLLM,
 *   computeSoftWarnings, derivePhase), then dispatches to preambleBuilders
 *   to produce a deterministic chat preamble + the next surfacing payload
 *   (next intake card OR review card OR warning text).
 *
 *   The LLM only fires for free-form user input ("change budget to $80",
 *   "what's CPM mean?", "looks good") — where reasoning actually helps.
 *
 * Note on proposePlanWithLLM: this IS still an LLM call, BUT it's a
 * single-shot generate-object call with Zod-validated output — not the
 * loop-prone tool stream that produced the snag/loop bugs. We keep it
 * because the structured plan articulation is what powers the review card.
 */

import { randomUUID } from "crypto";
import { loadStrategistContext } from "../loadContext";
import { emptyWorkingDraft } from "../schema";
import { classifyAudienceState } from "@/lib/audiences/state";
import { computeBudgetRecommendation } from "../computeBudgetRecommendation";
import { computeBudgetStrategy } from "../computeBudgetStrategy";
import { classifyGaps } from "../gapClassifier";
import { resolveSac } from "../sacResolver";
import { computeDecisionContext } from "../decisionContext";
import { proposePlanWithLLM } from "../llmPlanGenerator";
import { sanityCheck } from "../sanityCheck";
import { computeSoftWarnings } from "../computeSoftWarnings";
import { derivePhase as derivePhaseFn } from "../phaseDerivation";
import { refreshAudienceMatchStatus } from "@/services/meta/audiences/refreshMatchStatus";
import { persistCacheUpdates } from "../contextCache";
import {
  persistWorkingDraft,
  clearAudienceDefault,
  buildFunnelCardPayload,
  fusedEmitPlanDocument,
} from "../sharedHelpers";
import { logEvent } from "@/lib/utils/eventLog";
import { buildSyntheticTriggerResponse } from "./preambleBuilders";
import { runIntakeTurn } from "@/lib/ai/agents/blot/intakeConversation";
import { cardForNextIntakeCard } from "@/lib/ai/agents/blot/stateHelpers";
import { ackPricingFromSnapshot } from "@/lib/ai/agents/blot/stateHelpers/composePrefilled";

/**
 * Entry point. Signature mirrors runStrategist's so /api/chat/stream can
 * call either path with the same args.
 */
export async function runSyntheticTrigger({
  controller, encoder,
  userMessage,
  userMessageContent,
  cardType,
  brandKit, businessProfile,
  supabase, userId, conversationId, conversation, userEmail,
  objective = "SALES",
  pageContext = null,
  mentions = {},
}) {
  const emitSSE = (event) => {
    try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch (_) {}
  };
  const safeEnqueue = (data) => {
    try { controller.enqueue(typeof data === "string" ? encoder.encode(data) : data); return true; }
    catch (_) { return false; }
  };

  // Echo the user message immediately — mirrors runStrategist's SSE order so
  // the frontend's progressive-render code path is identical for both routes.
  let userMessageRow = userMessage;
  let userContent = userMessageContent;
  if (typeof userMessage === "string") {
    userContent = userMessage;
    userMessageRow = { id: `temp-${randomUUID()}`, role: "user", content: userMessage };
  }
  if (!userContent) userContent = userMessageRow?.content || "";

  emitSSE({ type: "user_message", message: userMessageRow });

  // ── Load context ──────────────────────────────────────────────────────
  let context;
  try {
    context = await loadStrategistContext({
      supabase, userId, conversationId, conversation,
      brandKit, businessProfile, mode: "plan", objective, pageContext,
    });
  } catch (err) {
    console.error("[synthetic] context load failed:", err.message);
    await logEvent({
      level: "error", source: "synthetic_trigger", eventType: "context.load_failed",
      message: `loadStrategistContext threw: ${err.message}`,
      context: { conversation_id: conversationId, card_type: cardType, stack: err.stack || null }, userId,
    });
    emitDeterministicError({ emitSSE, safeEnqueue, encoder, conversationId });
    return;
  }

  // ── Hydrate working_draft (intake-submit just wrote — context reads fresh) ──
  let workingDraft = context.working_draft;
  if (!workingDraft) {
    workingDraft = emptyWorkingDraft();
    if (context.discovery_intent && !workingDraft.user_inputs.intent) {
      workingDraft.user_inputs.intent = context.discovery_intent;
    }
    seedFromCampaignDefaults({ workingDraft, context, supabase, userId });
  }

  // @-mentions: same logic as runStrategist. Synthetic-trigger turns rarely
  // carry mentions (the user's input was a card submit, not free-form chat
  // with @-product), but pageContext-driven flows can. Stamp the pricing
  // ack inline when the snapshot shows the product is already complete —
  // matches the auto-ack handleProductPick / update_product_choice do, so
  // the PlanningPill ticks regardless of which surface chose the product.
  const mentionedProductId = Array.isArray(mentions?.products) ? mentions.products[0] : null;
  if (mentionedProductId && !workingDraft.user_inputs.product_id_choice) {
    const ack = ackPricingFromSnapshot(mentionedProductId, context.context_snapshot);
    workingDraft = {
      ...workingDraft,
      user_inputs: {
        ...workingDraft.user_inputs,
        product_id_choice: mentionedProductId,
        ...ack,
      },
      updated_at: new Date().toISOString(),
    };
  }

  // Persist first-turn seed before further computation — race-safe with the
  // end-of-turn write below since both go through the same persistWorkingDraft
  // helper (full metadata replacement, idempotent re-reads).
  if (!context.working_draft || mentionedProductId) {
    try {
      await persistWorkingDraft(supabase, conversationId, userId, conversation?.metadata, workingDraft);
    } catch (e) {
      console.warn("[synthetic] seed persist failed:", e.message);
    }
  }

  // Defensive ack stamp for cards whose only server effect is to flip a
  // *_acknowledged_at flag. If the /api/strategist/intake-submit POST failed
  // (network blip, DB write error, replication lag), the chat-stream request
  // still arrived here with cardType set. Stamping the ack in memory keeps
  // phase derivation honest — without this, recommendations_review would
  // re-fire, buildRecommendationsContinuation would re-emit the card, and
  // the user would land back on the same surface they just dismissed. The
  // end-of-turn persist writes the stamp through to the DB.
  if (cardType === "acknowledge_recommendations" && !workingDraft.user_inputs?.recommendations_acknowledged_at) {
    workingDraft = {
      ...workingDraft,
      user_inputs: {
        ...(workingDraft.user_inputs || {}),
        recommendations_acknowledged_at: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    };
    console.log("[synthetic] defensively stamped recommendations_acknowledged_at");
  }

  // ── Compute state (same modules, same order as runStrategist) ─────────
  const strategistCacheUpdates = {};

  const budgetRec = await computeBudgetRecommendation({
    workingDraft,
    contextSnapshot: context.context_snapshot,
    cache: conversation?.metadata?.strategist_cache || {},
    cacheUpdates: strategistCacheUpdates,
    supabase, userId,
  });
  if (budgetRec) {
    workingDraft = {
      ...workingDraft,
      blot_decisions: { ...(workingDraft.blot_decisions || {}), budget_recommendation: budgetRec },
    };
  }

  const budgetStrategy = budgetRec
    ? computeBudgetStrategy({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: budgetRec,
        extracted: null, // synthetic submit; no speculative chat extraction
      })
    : null;
  if (budgetStrategy) {
    workingDraft = {
      ...workingDraft,
      blot_decisions: { ...(workingDraft.blot_decisions || {}), budget_strategy: budgetStrategy },
    };
  }

  const gaps = classifyGaps(workingDraft, context.context_snapshot);

  // Audience match refresh (same gate as runStrategist: gather → plan transition).
  if (gaps.hard.length === 0 && !workingDraft.blot_decisions?.proposed_plan) {
    const audienceChoice = workingDraft.user_inputs?.customer_list_choice;
    if (audienceChoice && audienceChoice !== "cold_prospecting") {
      try {
        const refreshed = await refreshAudienceMatchStatus({
          supabase, userId, listId: audienceChoice,
        });
        workingDraft = {
          ...workingDraft,
          blot_decisions: {
            ...(workingDraft.blot_decisions || {}),
            audience_match_check: {
              list_id: audienceChoice,
              state: refreshed.state,
              match_count: refreshed.match_count,
              checked_at: new Date().toISOString(),
            },
          },
        };
        if (refreshed.refreshed && context.context_snapshot?.meta?.audiences) {
          context.context_snapshot = {
            ...context.context_snapshot,
            meta: {
              ...context.context_snapshot.meta,
              audiences: context.context_snapshot.meta.audiences.map((a) =>
                a.id === audienceChoice
                  ? {
                      ...a,
                      meta_match_count: refreshed.match_count,
                      meta_delivery_status: refreshed.delivery_status,
                      meta_operation_status: refreshed.operation_status,
                      meta_match_count_is_floor: refreshed.is_floor === true,
                    }
                  : a,
              ),
            },
          };
        }
      } catch (err) {
        console.warn("[synthetic] audience-refresh failed:", err.message);
      }
    }
  }

  // LLM plan articulator — only fires when all hard gaps are filled AND no
  // plan yet for this draft. Single-shot generate-object call, NOT the
  // conversational LLM stream. Same retry-with-sanity-feedback pattern as
  // runStrategist so review-card consumers see equivalent output.
  //
  // Skipped while SOFT/INFO recommendations are pending acknowledgement so
  // panel-driven fixes (Meta connect, pixel pick, audience upload) flow into
  // the latest context before plan generation. Mirrors the same gate in
  // runStrategist's pre-stream plan gen. Without this, the plan gets written
  // to working_draft.blot_decisions.proposed_plan but never emitted (phase =
  // recommendations_review), and the runStrategist post-ack gate then skips
  // fused emit because finalDraftHasNoPlan is false — leaving the user with
  // a "looks good" handoff from blot and no CampaignLinkCard.
  const recsPendingAck = (() => {
    if (workingDraft.user_inputs?.recommendations_acknowledged_at) return false;
    const softCount = gaps.soft?.length || 0;
    const infoCount = gaps.info?.length || 0;
    return (softCount + infoCount) > 0;
  })();
  if (gaps.hard.length === 0 && !workingDraft.blot_decisions?.proposed_plan && !recsPendingAck) {
    try {
      const decisionContext = computeDecisionContext({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: budgetRec,
      });

      let articulation = await proposePlanWithLLM({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        decisionContext,
      });
      let retryCount = 0;
      let sanityResult = null;
      if (articulation.plan) {
        sanityResult = sanityCheck(articulation.plan, {
          decision_context: decisionContext,
          working_draft: workingDraft,
          context_snapshot: context.context_snapshot,
        });
      }
      let finalPlan = articulation.plan;
      let finalSource = articulation.source;
      if (!finalPlan || (sanityResult && !sanityResult.ok)) {
        const { buildMinimalSafePlan } = await import("../llmPlanGenerator/minimalSafeFallback");
        finalPlan = buildMinimalSafePlan({
          decisionContext,
          workingDraft,
          contextSnapshot: context.context_snapshot,
        });
        finalSource = finalPlan ? "minimal_safe_fallback" : "no_viable_path";
      }
      if (finalPlan) {
        workingDraft = {
          ...workingDraft,
          blot_decisions: {
            ...(workingDraft.blot_decisions || {}),
            decision_context: decisionContext,
            proposed_plan: finalPlan,
            proposed_plan_meta: {
              source: finalSource,
              exclusion_auto_injected: sanityResult?.exclusion_auto_injected || null,
              retry_count: retryCount,
              generated_at: new Date().toISOString(),
              sanity_errors: sanityResult?.ok === false ? sanityResult.errors : null,
            },
          },
          updated_at: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn("[synthetic] llm-plan threw, continuing without proposed_plan:", err.message);
    }
  }

  // SAC state — always recompute (industry or sub_niche may have just been set).
  const sacState = resolveSac(
    context.context_snapshot?.business?.industry || null,
    workingDraft.user_inputs?.sub_niche_choice || null,
  );
  workingDraft = {
    ...workingDraft,
    blot_decisions: { ...(workingDraft.blot_decisions || {}), sac_state: sacState },
  };

  // Soft warnings (after plan articulation so checks can see proposed_plan).
  const softWarnings = computeSoftWarnings({
    draft: workingDraft,
    contextSnapshot: context.context_snapshot,
    objective: `OUTCOME_${objective}`,
  });
  workingDraft = {
    ...workingDraft,
    blot_decisions: { ...(workingDraft.blot_decisions || {}), soft_warnings: softWarnings },
    updated_at: new Date().toISOString(),
  };

  // ── Derive phase + dispatch preamble ──────────────────────────────────
  // Re-classify gaps from the post-mutation draft (audience refresh + plan
  // articulator + SAC + soft warnings have all run since the L173 gaps
  // snapshot) and pass into derivePhase so it doesn't re-do the work.
  let phaseGaps = classifyGaps(workingDraft, context.context_snapshot);
  let phase = derivePhaseFn(workingDraft, context.context_snapshot, phaseGaps);

  // Fused emit (synthetic-trigger path) — when card submission landed the
  // user in plan_review with a freshly articulated plan, bypass the
  // review-card hop entirely. Write the campaign_plans row server-side and
  // surface CampaignLinkCard on this same synthetic turn.
  let planDocument = null;
  if (phase === "plan_review" && workingDraft.blot_decisions?.proposed_plan) {
    const fused = await fusedEmitPlanDocument({
      supabase, userId, conversationId,
      brandKit, businessProfile,
      workingDraft,
      contextSnapshot: context.context_snapshot,
    });
    if (fused.planDocument) {
      planDocument = fused.planDocument;
      emitSSE({ type: "plan_document", data: planDocument });
      workingDraft = {
        ...workingDraft,
        user_inputs: {
          ...(workingDraft.user_inputs || {}),
          proposed_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      };
      // Re-derive so the preamble builder sees emit, not plan_review.
      phaseGaps = classifyGaps(workingDraft, context.context_snapshot);
      phase = derivePhaseFn(workingDraft, context.context_snapshot, phaseGaps);
      logEvent({
        level: "info", source: "synthetic", eventType: "plan.emitted",
        message: "Synthetic trigger emitted plan via fused-emit",
        context: {
          conversation_id: conversationId,
          plan_id: planDocument.plan_id,
          campaign_entity_id: planDocument.campaign_entity_id,
          path: "synthetic_fused",
        },
        userId,
      }).catch(() => {});
    } else {
      console.warn("[synthetic:fused-emit] failed:", fused.error);
    }
  }

  emitSSE({
    type: "strategist_state",
    phase,
    intent: "plan_action",
    gap_count: gaps.hard.length + gaps.soft.length,
  });

  // Gather-phase branch — LLM-driven prose + deterministic card surfacing
  // via runIntakeTurn (Phase 3 of the intake-conversation refactor).
  //
  // Replaces buildGatherContinuation's hard-coded "X locked in. Next: Y."
  // preamble with a real strategist's lead-in grounded in the user's
  // product/budget/brand context. The card itself is still surfaced
  // deterministically by runIntakeTurn — the LLM has no card-surfacing
  // tool, so it cannot loop on a filled field or pick the wrong card.
  //
  // Other phases (warnings_review, recommendations_review, plan_review,
  // emit) keep the deterministic preamble path — they don't have the
  // checklist-feel problem and their math-heavy prose stays more
  // reliable when produced by composeProfitabilityResponse /
  // buildRecommendations / buildEmitPreamble than by an LLM.
  if (phase === "gather") {
    // Use the same gated card resolver runIntakeTurn uses internally so the
    // funnel-card attachment decision agrees with the card actually surfaced.
    // Without the gate, product_pricing being next (because economics are
    // incomplete) would still pin funnel_card to budget_schedule and ship a
    // dead payload the frontend ignores.
    const nextCardType = cardForNextIntakeCard(workingDraft, context.context_snapshot);
    const funnelCardEnabled = process.env.STRATEGIST_PROMPT_THIN !== "true";
    const funnelPayload =
      nextCardType === "budget_schedule" && funnelCardEnabled
        ? buildFunnelCardPayload(budgetRec)
        : null;

    try {
      await runIntakeTurn({
        controller,
        encoder,
        supabase,
        userId,
        conversationId,
        conversation,
        workingDraft,
        contextSnapshot: context.context_snapshot,
        justSubmittedField: cardType,
        mode: "next_step",
        budgetRec,
        budgetStrategy,
        assistantMessagePath: "strategist",
        extraMessageMetadata: {
          mode: "plan",
          phase,
          intent: "plan_action",
          ...(funnelPayload && { funnel_card: funnelPayload }),
        },
      });
    } catch (err) {
      console.error("[synthetic] gather runIntakeTurn failed:", err.message);
      emitDeterministicError({ emitSSE, safeEnqueue, encoder, conversationId });
      return;
    }

    // Cache persistence still runs — strategist_cache writes are
    // independent of working_draft (which runIntakeTurn already persisted).
    strategistCacheUpdates.last_user_message_at = new Date().toISOString();
    if (Object.keys(strategistCacheUpdates).length > 0) {
      persistCacheUpdates(supabase, conversationId, userId, strategistCacheUpdates)
        .catch((e) => console.warn("[synthetic] cache updates persist failed:", e.message));
    }

    console.log("[synthetic:turn:end] gather (LLM)");
    console.dir(
      {
        card_type: cardType,
        phase_after: phase,
        next_card: nextCardType,
        funnel_card_attached: !!funnelPayload,
      },
      { depth: null, colors: true }
    );
    try { controller.close(); } catch (_) {}
    return;
  }

  // Non-gather phases — deterministic preamble + card / recommendations
  // / plan_document surfacing. Unchanged from pre-Phase-3 behavior.
  const { preamble, intakeCardRequest, recommendationsPayload } = buildSyntheticTriggerResponse({
    phase,
    justSubmittedCardType: cardType,
    workingDraft,
    contextSnapshot: context.context_snapshot,
    gaps: phaseGaps,
    budgetRec,
    budgetStrategy,
    planEmitted: !!planDocument,
  });

  if (preamble) {
    emitSSE({ type: "chunk", content: preamble });
  }

  // ── Persist finalDraft + cache ────────────────────────────────────────
  // Re-read fresh metadata so we don't clobber concurrent writes from other
  // tabs (intake-submit, settings, etc.). Same pattern as runStrategist
  // end-of-turn block.
  try {
    const { data: freshConv } = await supabase
      .from("conversations").select("metadata")
      .eq("id", conversationId).eq("user_id", userId).maybeSingle();
    const freshMeta = freshConv?.metadata || {};
    await supabase.from("conversations")
      .update({ metadata: { ...freshMeta, working_draft: workingDraft } })
      .eq("id", conversationId).eq("user_id", userId);
  } catch (e) {
    console.warn("[synthetic] finalDraft persist failed:", e.message);
  }

  strategistCacheUpdates.last_user_message_at = new Date().toISOString();
  if (Object.keys(strategistCacheUpdates).length > 0) {
    persistCacheUpdates(supabase, conversationId, userId, strategistCacheUpdates)
      .catch((e) => console.warn("[synthetic] cache updates persist failed:", e.message));
  }

  // Funnel card payload — attach when this turn surfaces a budget_schedule
  // card AND the funnel estimator (AI Call B) produced sourced ranges.
  // Mirrors runStrategist's funnel rendering so the card surfaces on
  // synthetic-trigger turns too. Without this, the funnel card would only
  // appear on LLM turns, leaving submit-flow users without the visual.
  // Gated off in thin mode (STRATEGIST_PROMPT_THIN=true) — see runStrategist.js
  // for the rationale (the card duplicates what the chat now explains).
  const showBudgetCards = intakeCardRequest?.card_type === "budget_schedule";
  const funnelCardEnabled = process.env.STRATEGIST_PROMPT_THIN !== "true";
  const funnelPayload = (showBudgetCards && funnelCardEnabled) ? buildFunnelCardPayload(budgetRec) : null;

  // ── Build assistant message metadata + emit done ──────────────────────
  const messageMetadata = {
    mode: "plan",
    path: "strategist",
    phase,
    intent: "plan_action",
    ...(intakeCardRequest && { intake_card_request: intakeCardRequest }),
    ...(planDocument && {
      plan_id: planDocument.plan_id,
      plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id,
      campaign_name: planDocument.campaign_name,
    }),
    ...(recommendationsPayload && { recommendations: recommendationsPayload }),
    ...(funnelPayload && { funnel_card: funnelPayload }),
  };

  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: preamble || "",
    tokens_prompt: 0,
    tokens_completion: 0,
    tokens_total: 0,
    created_at: new Date().toISOString(),
    metadata: messageMetadata,
  };

  safeEnqueue(encoder.encode(`data: ${JSON.stringify({
    type: "done",
    message: optimisticMessage,
    tokens: { prompt: 0, completion: 0, total: 0 },
  })}\n\n`));
  try { controller.close(); } catch (_) {}

  // Persist the assistant message (fire-and-forget — done event already sent).
  supabase.from("chat_messages").insert({
    conversation_id: conversationId,
    role: "assistant",
    content: preamble || "",
    tokens_prompt: 0,
    tokens_completion: 0,
    tokens_total: 0,
    metadata: messageMetadata,
  }).select().single().then(({ error }) => {
    if (error) console.error("[synthetic] persist message failed:", error);
  });

  console.log("[synthetic:turn:end]");
  console.dir({
    card_type: cardType,
    phase_after: phase,
    intake_card: intakeCardRequest?.card_type || null,
    plan_emitted: !!planDocument,
    recommendations_rendered: !!recommendationsPayload,
    recommendations_soft_count: recommendationsPayload?.soft?.length || 0,
    recommendations_info_count: recommendationsPayload?.info?.length || 0,
    preamble_chars: preamble?.length || 0,
  }, { depth: null, colors: true });

  // After a fused emit, wipe the conversation's working_draft and stamp
  // active_plan_id — mirrors the post-propose_plan_document cleanup in
  // runStrategist so the next turn boots from the persisted plan rather
  // than re-articulating from a stale draft.
  if (planDocument?.plan_id) {
    try {
      const { data: freshConv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", conversationId)
        .eq("user_id", userId)
        .maybeSingle();
      const freshMeta = freshConv?.metadata || {};
      await supabase
        .from("conversations")
        .update({ metadata: { ...freshMeta, active_plan_id: planDocument.plan_id, working_draft: null } })
        .eq("id", conversationId)
        .eq("user_id", userId);
    } catch (e) {
      console.warn("[synthetic] post-emit metadata write failed:", e.message);
    }
  }
}

// ── Internals ──────────────────────────────────────────────────────────────

/**
 * Seed working_draft from per-account campaign_defaults on first turn.
 * Mirrors the seed block in runStrategist.js lines 211-259. Audience state
 * validation uses classifyAudienceState so a saved-as-default audience that's
 * gone terminal-dead gets cleared instead of seeded.
 */
function seedFromCampaignDefaults({ workingDraft, context, supabase, userId }) {
  const defaults = context.context_snapshot?.business?.campaign_defaults || {};

  if (defaults.geo?.behavior === "use_default" && defaults.geo?.intent) {
    workingDraft.user_inputs.geo_intent = defaults.geo.intent;
  }
  if (defaults.pixel?.behavior === "use_default" && defaults.pixel?.id) {
    workingDraft.user_inputs.pixel_id_choice = defaults.pixel.id;
  }
  if (defaults.audience?.behavior === "use_default" && defaults.audience?.customer_list_id) {
    const savedId = defaults.audience.customer_list_id;
    if (savedId === "cold_prospecting") {
      workingDraft.user_inputs.customer_list_choice = savedId;
    } else {
      const audienceList = context.context_snapshot?.meta?.audiences || [];
      const saved = audienceList.find((a) => a.id === savedId);
      const savedState = saved ? classifyAudienceState(saved) : "unknown";
      if (savedState === "ready") {
        workingDraft.user_inputs.customer_list_choice = savedId;
      } else if (savedState === "matching" || savedState === "tos_pending") {
        // Transient — leave gap open; intake card will surface naturally.
      } else {
        // Terminal-dead — clear the stale default.
        clearAudienceDefault({ supabase, userId }).catch(() => {});
      }
    }
  }
}

function emitDeterministicError({ emitSSE, safeEnqueue, encoder }) {
  emitSSE({
    type: "chunk",
    content: "Couldn't process the submission cleanly — try refreshing or message again.",
  });
  safeEnqueue(encoder.encode(`data: ${JSON.stringify({
    type: "done",
    message: null,
    tokens: { prompt: 0, completion: 0, total: 0 },
  })}\n\n`));
}
