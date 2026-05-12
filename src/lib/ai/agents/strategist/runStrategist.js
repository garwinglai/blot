/**
 * Strategist agent runner — Path C entry point.
 *
 * Per turn:
 *   1. Load context_snapshot (cached + reshaped).
 *   2. Initialize working_draft on metadata.working_draft if absent
 *      (seeded with discovery_intent on first turn).
 *   3. classifyStrategistIntent → plan_action / plan_question / educational / off_topic / resume_planning
 *   4. derivePhase from working_draft → gather / warnings_review / plan_review / emit
 *   5. classifyGaps (HARD/SOFT/INFO) — drives prompt + UI.
 *   6. buildToolsForPhase — phase + intent gated tool registry.
 *   7. buildStrategistPrompt — 8-section prompt with phase + intent context.
 *   8. Stream LLM via fallback chain; persist working_draft updates between turns.
 *
 * Failure handling kept from Path B: tool errors logged + retried via the
 * multi-step fallback (restricted toolset + explicit continuation prompt).
 */

import { randomUUID } from "crypto";
import { streamTextWithFallback } from "@/lib/ai/core";
import { loadStrategistContext } from "./loadContext";
import { buildStrategistPromptParts } from "./systemPrompt";
import { buildToolsForPhase, buildFallbackToolsForPhase } from "./tools/registry";
import { classifyStrategistIntent } from "@/lib/ai/classification/classifyStrategistIntent";
import { derivePhase as derivePhaseFn } from "./phaseDerivation";
import { classifyGaps } from "./gapClassifier";
import { emptyWorkingDraft } from "./schema";
import { computeSoftWarnings } from "./computeSoftWarnings";
import { refreshAudienceMatchStatus } from "@/services/meta/audiences/refreshMatchStatus";
import { computeBudgetRecommendation } from "./computeBudgetRecommendation";
import { computeBudgetStrategy } from "./computeBudgetStrategy";
import { runDeltaPoll, shouldRunDeltaPoll } from "./metaDeltaPoll";
import { persistCacheUpdates } from "./contextCache";
import { computeDecisionContext } from "./decisionContext";
import { proposePlanWithLLM } from "./llmPlanGenerator";
import { sanityCheck, formatErrorsForLLMRetry } from "./sanityCheck";
import { computeAttention } from "./computeAttention";
import { resolveSac, isSacActive } from "./sacResolver";
import { composePrefilledFromWorkingDraft } from "./composePrefilled";
import { incrementUsage } from "@/lib/utils/rateLimit";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { logEvent } from "@/lib/utils/eventLog";
import { classifyAudienceState } from "@/lib/audiences/state";
import {
  persistWorkingDraft,
  composeProfitabilityResponse,
  enrichIntakeCardRequest,
  buildReviewCardData,
  clearAudienceDefault,
} from "./sharedHelpers";

const TOOL_STATUS_PHRASES = {
  compute_break_even: "Running the break-even math",
  compute_target_cpa: "Computing target CPA",
  compute_min_daily_budget: "Checking the learning-phase floor",
  check_learning_viability: "Stress-testing budget against the 50-events rule",
  project_profitability: "Running profitability projection",
  pick_optimization_event: "Picking the right optimization event",
  get_industry_benchmarks: "Looking up industry priors",
  calibrate_metrics: "Calibrating against your past Meta campaigns",
  get_seasonality_multiplier: "Factoring seasonality",
  project_outcome_at_budget: "Modeling outcomes at this budget",
  get_top_products: "Reading your catalog",
  get_past_winning_angles: "Pulling winning angles from past campaigns",
  get_product_cohort_metrics: "Reading per-product order history",
  consult_brand_context: "Reading your brand kit",
  web_search: "Checking current Meta best practices",
  ask_user: "",
  request_panel: "",
  request_intake_card: "",
  update_user_intent: "",
  update_product_choice: "",
  update_aov_override: "",
  update_margin_override: "",
  extract_budget_intent: "",
  update_geo: "",
  update_pixel_choice: "",
  update_customer_list_choice: "",
  update_sub_niche: "",
  append_user_note: "",
  acknowledge_warnings: "",
  commit_propose: "",
  propose_plan_document: "Drafting your plan",
  propose_plan_edit: "Updating the plan",
};

export async function runStrategist({
  controller, encoder,
  userMessage,
  userMessageContent,
  history = [],
  brandKit, businessProfile,
  supabase, userId, conversationId, conversation, userEmail,
  mode = "converse",
  objective = "SALES",
  plan = null, planId = null,
  pageContext = null,
  mentions = {},
}) {
  let userMessageRow = userMessage;
  let userContent = userMessageContent;
  if (typeof userMessage === "string") {
    userContent = userMessage;
    userMessageRow = { id: `temp-${randomUUID()}`, role: "user", content: userMessage };
  }
  if (!userContent) userContent = userMessageRow?.content || "";

  const emitSSE = (event) => {
    try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch (_) {}
  };
  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) { return false; }
  };

  emitSSE({ type: "user_message", message: userMessageRow });
  emitSSE({ type: "thinking", step: "Reading what I know about your business..." });

  // ── Strategist cache + delta-poll (backgrounded) ──────────────────────
  // We own a single `strategistCacheUpdates` bag for this turn. Every
  // strategist-internal write goes here and gets persisted at the end.
  // The bag is also passed to relevanceMatcher / funnelEstimator inside
  // computeBudgetRecommendation so AI calls cache through it.
  const strategistCache = conversation?.metadata?.strategist_cache || {};
  const strategistCacheUpdates = {};

  // Idle-gap detection: when the user has been away >30 min, the past Meta
  // data could have shifted (campaign launched in Meta UI, audience changed,
  // creative swapped). Previously this BLOCKED context load on a Meta API
  // round-trip (300-800ms on the critical path). Now fire-and-forget — when
  // changes are detected the invalidation lands on `conversation.metadata`
  // BEFORE end-of-turn cache persist, so the bookmarks ship to next turn.
  // Trade-off: this turn may use slightly stale past_meta_ad_sets when the
  // user added a campaign in Meta UI during their absence. Acceptable —
  // next turn picks up fresh data.
  const lastUserMessageAt = strategistCache.last_user_message_at || null;
  const shouldPoll = shouldRunDeltaPoll({ lastUserMessageAt });
  const deltaPollPromise = shouldPoll
    ? (async () => {
        try {
          const { data: integration } = await supabase
            .from("user_integrations")
            .select("access_token, ad_account_id")
            .eq("user_id", userId).eq("platform", "meta").eq("is_active", true)
            .not("ad_account_id", "is", null).maybeSingle();
          if (!integration?.access_token || !integration?.ad_account_id) return null;
          const deltaResult = await runDeltaPoll({
            cacheUpdates: strategistCacheUpdates,
            bookmarks: strategistCache.meta_bookmarks || null,
            accessToken: integration.access_token,
            adAccountId: integration.ad_account_id,
          });
          if (deltaResult.changed) {
            if (!conversation.metadata) conversation.metadata = {};
            if (!conversation.metadata.strategist_cache) conversation.metadata.strategist_cache = {};
            conversation.metadata.strategist_cache.meta_relevance = null;
            conversation.metadata.strategist_cache.past_meta_ad_sets = null;
            console.log("[strategist:delta-poll] changes detected — invalidated for next turn", deltaResult.changed_counts);
          }
          return deltaResult;
        } catch (err) {
          console.warn("[strategist:delta-poll] threw, continuing with stale cache:", err.message);
          return null;
        }
      })()
    : Promise.resolve(null);

  // ── Intent classification + context load in parallel ──────────────────
  // Intent is needed BEFORE computeBudgetRecommendation so we can skip the
  // expensive cascade on educational / off_topic turns. The classifier
  // doesn't need context (just user content + recent history), so we kick
  // it off concurrent with the heavy context load. On most turns context
  // load dominates (1500-3000ms cold), so intent classification finishes
  // "for free" inside that window.
  const contextLoadMode = mode;  // tier-2 gate stays mode-driven for now
  const recentHistoryForIntent = history.slice(-3);
  const intentPromise = classifyStrategistIntent({
    content: userContent,
    recentMessages: recentHistoryForIntent,
  }).catch((err) => {
    console.warn("[strategist:intent] classifier failed, defaulting to plan_action:", err.message);
    return { intent: "plan_action" };
  });

  let context;
  let intent;
  try {
    const [ctxResult, intentResult] = await Promise.all([
      loadStrategistContext({
        supabase, userId, conversationId, conversation,
        brandKit, businessProfile, mode: contextLoadMode, objective, pageContext,
      }),
      intentPromise,
    ]);
    context = ctxResult;
    intent = intentResult.intent;
  } catch (err) {
    console.error("[strategist] context load failed:", err.message);
    await logEvent({
      level: "error", source: "strategist", eventType: "context.load_failed",
      message: `loadStrategistContext threw: ${err.message}`,
      context: { conversation_id: conversationId, stack: err.stack || null }, userId,
    });
    emitSSE({ type: "chunk", content: "I hit a snag loading your account context. Try again in a moment." });
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: null, tokens: { total: 0 } })}\n\n`));
    try { controller.close(); } catch (_) {}
    return;
  }

  // On educational / off_topic turns, the strategist is in read-only mode:
  // no plan mutation, no budget cascade, no plan articulation. Skipping
  // computeBudgetRecommendation + computeBudgetStrategy + the LLM plan
  // articulator saves 400-1500ms per turn when the user is asking a concept
  // question instead of progressing the plan.
  const isReadOnlyTurn = intent === "educational" || intent === "off_topic";

  emitSSE({ type: "thinking", step: isReadOnlyTurn ? "Pulling the answer together..." : "Pulling the math on your plan..." });

  // ── Initialize / hydrate working_draft ────────────────────────────────
  let workingDraft = context.working_draft;
  if (!workingDraft) {
    workingDraft = emptyWorkingDraft();
    if (context.discovery_intent && !workingDraft.user_inputs.intent) {
      workingDraft.user_inputs.intent = context.discovery_intent;
    }
    // Pre-populate from per-account campaign_defaults when the user previously
    // checked "Save as my default" on an intake card. Each default carries
    // `behavior: "use_default" | "ask_every_time"` — "ask_every_time" or absent
    // key means surface the card as normal.
    const defaults = context.context_snapshot?.business?.campaign_defaults || {};
    if (defaults.geo?.behavior === "use_default" && defaults.geo?.intent) {
      workingDraft.user_inputs.geo_intent = defaults.geo.intent;
      console.log("[strategist:seed] auto-filled geo_intent from campaign_defaults");
    }
    if (defaults.pixel?.behavior === "use_default" && defaults.pixel?.id) {
      workingDraft.user_inputs.pixel_id_choice = defaults.pixel.id;
      console.log("[strategist:seed] auto-filled pixel_id_choice from campaign_defaults");
    }
    if (defaults.audience?.behavior === "use_default" && defaults.audience?.customer_list_id) {
      // customer_list_id is either a real audience UUID or the
      // "cold_prospecting" sentinel — both close the gap.
      //
      // Cold-prospecting is always-stable; seed unconditionally. Real audience
      // ids need state validation: a saved-as-default audience that's
      // currently `matching` shouldn't seed yet (the card would surface
      // with a "Matching…" badge so the user can decide whether to wait or
      // pick another). An audience in a terminal-dead state (`too_small`,
      // `failed`) should clear the saved default and re-surface the card.
      const savedId = defaults.audience.customer_list_id;
      if (savedId === "cold_prospecting") {
        workingDraft.user_inputs.customer_list_choice = savedId;
        console.log("[strategist:seed] auto-filled customer_list_choice from campaign_defaults");
      } else {
        const audienceList = context.context_snapshot?.meta?.audiences || [];
        const saved = audienceList.find((a) => a.id === savedId);
        const savedState = saved ? classifyAudienceState(saved) : "unknown";
        if (savedState === "ready") {
          workingDraft.user_inputs.customer_list_choice = savedId;
          console.log("[strategist:seed] auto-filled customer_list_choice from campaign_defaults (state=ready)");
        } else if (savedState === "matching" || savedState === "tos_pending") {
          // Transient not-ready — keep the saved default; just don't seed this
          // turn. The intake card will surface with the saved audience
          // visible so the user can pick it (it's selectable in matching) or
          // pick something else.
          console.log(`[strategist:seed] skipped customer_list seed — saved default in transient state (${savedState})`);
        } else {
          // Terminal-dead (too_small / failed / unknown / audience deleted).
          // Clear the saved default so the user has to re-tick "Save as
          // default" on whatever they pick next. Fire-and-forget — failure
          // to clear shouldn't block the turn; next time we'll just try
          // again with the same outcome.
          console.log(`[strategist:seed] clearing stale audience default (state=${savedState}, id=${savedId})`);
          clearAudienceDefault({ supabase, userId, currentDefaults: defaults }).catch((e) => {
            console.warn("[strategist:seed] clearAudienceDefault failed:", e.message);
          });
        }
      }
    }
  }
  // NOTE: context_snapshot is intentionally NOT stored on the draft. It's
  // loaded fresh every turn by `loadStrategistContext` and threaded as an
  // explicit param to resolvers / classifyGaps / derivePhase. Storing it on
  // the persisted draft caused drift bugs (AOV/margin gaps appearing after
  // tool calls because the persisted snapshot got stale or lost).

  // ── Resolve @ and # mentions ──────────────────────────────────────────
  // Frontend @-product / #-asset / /-integration mentions arrive tagged with
  // database IDs. We use IDs directly instead of fuzzy-matching names.
  //   @product → auto-fill product_id_choice (only when empty, never override)
  //   #asset   → surfaced in system prompt as [MENTIONED ASSETS] for creative reference
  const mentionedProductId = Array.isArray(mentions?.products) ? mentions.products[0] : null;
  const mentionedAssetIds = Array.isArray(mentions?.assets) ? mentions.assets : [];
  const mentionedIntegrations = Array.isArray(mentions?.integrations) ? mentions.integrations : [];

  if (mentionedProductId && !workingDraft.user_inputs.product_id_choice) {
    workingDraft = {
      ...workingDraft,
      user_inputs: { ...workingDraft.user_inputs, product_id_choice: mentionedProductId },
      updated_at: new Date().toISOString(),
    };
    console.log("[strategist:mention] auto-filled product_id_choice =", mentionedProductId);
  }
  if (mentionedAssetIds.length > 0) {
    console.log("[strategist:mention] assets referenced =", mentionedAssetIds);
  }
  if (mentionedIntegrations.length > 0) {
    console.log("[strategist:mention] integrations referenced =", mentionedIntegrations);
  }

  // Persist any first-turn / mention-driven seeding.
  // Awaited because the end-of-turn metadata write (below) needs this row landed
  // before it re-reads fresh metadata, otherwise we race and lose the seeding.
  if (!context.working_draft || mentionedProductId) {
    try {
      await persistWorkingDraft(supabase, conversationId, userId, conversation?.metadata, workingDraft);
      console.log("[strategist:persist] seeded working_draft (first turn / mention)");
    } catch (e) {
      console.warn("[strategist:persist] seeding failed:", e.message);
    }
  }

  // ── Deterministic budget recommendation ───────────────────────────────
  // Computed only on plan-progress turns. NOW ASYNC: invokes AI Call A
  // (relevanceMatcher) and AI Call B (funnelEstimator) when needed. Both
  // are cached by hashed key so most turns hit cache. The LLM never decides
  // when to invoke these — the engine decides based on data availability
  // (calibrated → Call A → Call B → playbook fallback → null). Math itself
  // stays deterministic.
  //
  // Skipped on read-only turns (educational, off_topic) — those don't mutate
  // the plan, so re-computing budgets is pure waste (400-1500ms when AI
  // calls fire on a cache miss).
  const budgetRec = isReadOnlyTurn ? null : await computeBudgetRecommendation({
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
    console.log("[strategist:budget_rec]");
    console.dir({
      verdict: budgetRec.verdict,
      stated: budgetRec.stated_daily_cents,
      recommended: budgetRec.recommended_daily_cents,
      projected_cpa: budgetRec.projected_cpa_cents,
      projected_source: budgetRec.projected_source,
      profitable: budgetRec.profitable,
    }, { depth: null, colors: true });
  }

  // ── Strategy classifier ──────────────────────────────────────────────
  // Wraps budgetRec with the case classifier (default / daily_below_floor /
  // total_only / deadline_locked / volume / roas / cpa_cap / frontload).
  // Adds composed kill / refresh / scale rules so the merged budget+schedule
  // card shows them inline. extracted=null until the budget intent extraction
  // tool fires — until then, the classifier reads what's already on
  // budget_intent + budgetRec.stated_daily_cents.
  // Speculative extraction (budget_extraction) influences case classification
  // ONLY when it's newer than the user's last confirmed submission. Once the
  // user clicks the card, `budget_intent.confirmed_at` advances, and any
  // older speculative chat signals are dropped from consideration. New chat
  // questions can re-extract and supersede.
  const budgetStrategy = budgetRec
    ? computeBudgetStrategy({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: budgetRec,
        extracted: pickExtraction(workingDraft),
      })
    : null;
  if (budgetStrategy) {
    workingDraft = {
      ...workingDraft,
      blot_decisions: { ...(workingDraft.blot_decisions || {}), budget_strategy: budgetStrategy },
    };
    console.log("[strategist:budget_strategy]");
    console.dir({
      case: budgetStrategy.case,
      stated_shape: budgetStrategy.stated_shape,
      recommended_daily: budgetStrategy.recommended_daily_cents,
      recommended_duration: budgetStrategy.recommended_duration_days,
      kill_cpa: budgetStrategy.kill_cpa_cents,
      frontload_eligible: budgetStrategy.frontload_option?.eligible,
      honored: budgetStrategy.honored_user_inputs,
      options: budgetStrategy.options.map((o) => o.label),
    }, { depth: null, colors: true });
  }

  // ── Gap classification ────────────────────────────────────────────────
  // contextSnapshot threaded explicitly so resolvers don't depend on
  // potentially-stale draft.context_snapshot. Intent was already classified
  // upstream in parallel with loadStrategistContext.
  const gaps = classifyGaps(workingDraft, context.context_snapshot);

  // ── Audience matching refresh (gather → plan transition only) ─────────
  // When all hard gaps clear AND the user picked a real audience id (not the
  // cold_prospecting sentinel), check whether the audience is still in
  // matching state with Meta. If so, hit Meta once for fresh count, update
  // the customer_lists row, and stamp working_draft so the strategist can
  // surface the situation to the user.
  //
  // Only runs ONCE at this transition (when the LLM strategist hasn't
  // articulated a plan yet for this draft) to avoid hitting Meta on every
  // chat turn after that.
  if (gaps.hard.length === 0 && !workingDraft.blot_decisions?.proposed_plan) {
    const audienceChoice = workingDraft.user_inputs?.customer_list_choice;
    const isRealAudienceId = audienceChoice && audienceChoice !== "cold_prospecting";
    if (isRealAudienceId) {
      try {
        const refreshed = await refreshAudienceMatchStatus({
          supabase, userId, listId: audienceChoice,
        });
        console.log("[strategist:audience-refresh]", JSON.stringify({
          listId: audienceChoice,
          state: refreshed.state,
          match_count: refreshed.match_count,
          refreshed: refreshed.refreshed,
        }));
        // Stamp the result on working_draft so the system prompt's audience
        // usage block (and the review card later) can react. Live-bumps the
        // matching audience's match_count in context_snapshot too so the same
        // turn's prompt build sees fresh data.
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
        // Update the in-memory context too so audience usage block + decision
        // context re-derive from the fresh Meta signals within the same turn.
        // We patch all of (match_count, delivery_status, operation_status,
        // is_floor) — the privacy-floor case returns null match_count but the
        // other three are still meaningful, so this can't be gated on count.
        // Immutable rebuild — the snapshot may be referenced by upstream
        // cache layers and mutating it in place is a footgun.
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

        // Bust the persisted strategist_cache.audiences section so the NEXT
        // turn re-loads from DB rather than seeing pre-refresh state. Same
        // pattern as the audience-check endpoint. Without this, a single
        // poll fixes this turn but the next turn sees stale data again.
        if (refreshed.refreshed) {
          try {
            const conv = conversation;
            const meta = conv?.metadata || {};
            const cache = meta.strategist_cache || {};
            if (cache.audiences) {
              const nextCache = { ...cache };
              delete nextCache.audiences;
              await supabase
                .from("conversations")
                .update({ metadata: { ...meta, strategist_cache: nextCache } })
                .eq("id", conv.id)
                .eq("user_id", userId);
              // Reflect the bust locally so any later code on this turn that
              // checks the cache also sees the audiences section as gone.
              if (conversation?.metadata?.strategist_cache) {
                delete conversation.metadata.strategist_cache.audiences;
              }
            }
          } catch (cacheErr) {
            console.warn("[strategist:audience-refresh] cache bust failed:", cacheErr.message);
          }
        }
      } catch (err) {
        console.warn("[strategist:audience-refresh] failed:", err.message);
      }
    }
  }

  // ── LLM strategist: decision_context + LLM plan articulator ─────────────
  // Build the three-layer strategist brief and have the LLM articulate it as
  // a structured plan. The output is persisted on blot_decisions so the
  // review card + propose_plan_document tool can read the same source.
  //
  // Skips when: hard gaps remain, plan already proposed (proposed_at set),
  // OR a proposed_plan already exists for this turn's draft (cached).
  const planAlreadyProposed = workingDraft.user_inputs?.proposed_at != null;
  const draftHasNoPlan = !workingDraft.blot_decisions?.proposed_plan;
  if (gaps.hard.length === 0 && !planAlreadyProposed && draftHasNoPlan) {
    try {
      const decisionContext = computeDecisionContext({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: budgetRec,
      });

      // First articulator pass.
      let articulation = await proposePlanWithLLM({
        workingDraft,
        contextSnapshot: context.context_snapshot,
        decisionContext,
      });

      // Sanity check + single retry on hard violation.
      let retryCount = 0;
      let sanityResult = null;
      if (articulation.plan) {
        sanityResult = sanityCheck(articulation.plan, {
          decision_context: decisionContext,
          working_draft: workingDraft,
          context_snapshot: context.context_snapshot,
        });
        if (!sanityResult.ok) {
          retryCount = 1;
          console.warn("[strategist:llm-plan] sanity check failed; retrying once with feedback", {
            error_count: sanityResult.errors.length,
          });
          // Second articulator pass with explicit feedback in the prompt.
          // We append the feedback to the working_draft.user_inputs.notes
          // temporarily so the LLM sees it without restructuring the prompt.
          const retryWorkingDraft = {
            ...workingDraft,
            user_inputs: {
              ...workingDraft.user_inputs,
              notes: [
                ...(workingDraft.user_inputs?.notes || []),
                `[SYSTEM RETRY] ${formatErrorsForLLMRetry(sanityResult.errors)}`,
              ],
            },
          };
          articulation = await proposePlanWithLLM({
            workingDraft: retryWorkingDraft,
            contextSnapshot: context.context_snapshot,
            decisionContext,
          });
          if (articulation.plan) {
            sanityResult = sanityCheck(articulation.plan, {
              decision_context: decisionContext,
              working_draft: workingDraft,
              context_snapshot: context.context_snapshot,
            });
          }
        }
      }

      // If still failing OR articulator returned null → minimal-safe fallback.
      // proposePlanWithLLM internally falls back when LLM call errors, but a
      // sanity-check fail bypasses that — we trigger fallback here.
      let finalPlan = articulation.plan;
      let finalSource = articulation.source;
      if (!finalPlan || (sanityResult && !sanityResult.ok)) {
        const { buildMinimalSafePlan } = await import("./llmPlanGenerator/minimalSafeFallback");
        finalPlan = buildMinimalSafePlan({
          decisionContext,
          workingDraft,
          contextSnapshot: context.context_snapshot,
        });
        finalSource = finalPlan ? "minimal_safe_fallback" : "no_viable_path";
        if (finalPlan) {
          // Run sanity check on the fallback too — it should always pass by construction.
          sanityResult = sanityCheck(finalPlan, {
            decision_context: decisionContext,
            working_draft: workingDraft,
            context_snapshot: context.context_snapshot,
          });
        }
      }

      // Persist decision_context + proposed_plan so the next turn (and the
      // propose_plan_document tool) reads the same source the LLM saw.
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
      console.log("[strategist:llm-plan:persisted]", JSON.stringify({
        source: finalSource,
        retry_count: retryCount,
        exclusion_auto_injected: !!sanityResult?.exclusion_auto_injected,
        sanity_ok: sanityResult?.ok ?? null,
      }));
    } catch (err) {
      console.warn("[strategist:llm-plan] threw, continuing without proposed_plan:", err.message);
    }
  }

  // ── SAC (Special Ad Category) resolution ──────────────────────────────
  // Computed every turn — both because the user's industry can change and
  // because sub_niche_choice can change between turns. Stashed on
  // blot_decisions so the LLM (via system prompt) and downstream consumers
  // (review card, plan articulator, audience strategy) can read it.
  //
  // For mandatory-SAC industries (Real Estate, Political, Employment,
  // Gambling), this fires the moment we know the industry — no card needed,
  // no user input awaited. For conditional-SAC industries (Legal Services,
  // Finance & Insurance, etc.), the regime resolves only after sub_niche_choice
  // is set; until then, sac.sub_niche_pending is true so the LLM knows to
  // surface the card AND warn the user.
  const sacState = resolveSac(
    context.context_snapshot?.business?.industry || null,
    workingDraft.user_inputs?.sub_niche_choice || null,
  );
  workingDraft = {
    ...workingDraft,
    blot_decisions: { ...(workingDraft.blot_decisions || {}), sac_state: sacState },
  };
  console.log("[strategist:sac]", JSON.stringify({
    regime: sacState.regime,
    categories: sacState.categories,
    requires_sub_niche: sacState.requires_sub_niche,
    sub_niche_pending: sacState.sub_niche_pending,
    industry: sacState.industry_label,
    restriction_count: sacState.restrictions.length,
  }));

  const phase = derivePhaseFn(workingDraft, context.context_snapshot);

  console.log("[strategist:turn:start]");
  console.dir({
    user_message_excerpt: (userContent || "").slice(0, 120),
    phase, intent,
    hard_gaps: gaps.hard.map((g) => g.field),
    soft_gaps: gaps.soft.map((g) => g.field),
    has_proposed_plan: !!workingDraft.blot_decisions?.proposed_plan,
    has_target_cpa: !!workingDraft.blot_decisions?.target_cpa_cents,
    soft_warnings: workingDraft.blot_decisions?.soft_warnings?.length || 0,
  }, { depth: null, colors: true });

  emitSSE({ type: "strategist_state", phase, intent, gap_count: gaps.all.length });
  emitSSE({ type: "thinking", step: "Drafting your response..." });

  // ── Build prompt + tools ──────────────────────────────────────────────
  // Split prompt into static prefix (role + Meta best practices + output
  // format — byte-identical across turns) and dynamic suffix (phase, draft,
  // context, gaps, constraints). The prefix gets Anthropic ephemeral cache
  // control via the messages array below; cache reads cost 10% of writes
  // and shave 500-1500ms off first-token latency on warm hits.
  //
  // First-turn context summary: when the user first signals intent to run
  // ads (intent === "plan_action") and we haven't shown a context summary
  // yet for this conversation, instruct the LLM to lead with a structured
  // "what I found / what I still need" message. Flag flips to true after a
  // successful stream so subsequent turns don't repeat it.
  const shouldEmitIntroSummary = !strategistCache.intro_summary_shown && intent === "plan_action";

  const { staticPrefix, dynamicSuffix } = buildStrategistPromptParts({
    context, mode, intent, phase, gaps, userMessage: userContent,
    mentions: { products: mentions?.products || [], assets: mentionedAssetIds, integrations: mentionedIntegrations },
    shouldEmitIntroSummary,
  });
  // Compose `prefilled` for proposePlanDocument so SAC fields actually flow
  // into plan_data. Without this, special_ad_categories ships as [] and Meta
  // rejects regulated-industry campaigns at push.
  const prefilled = composePrefilledFromWorkingDraft({
    workingDraft, contextSnapshot: context.context_snapshot,
    brandKit, businessProfile,
  });

  const toolCtx = {
    supabase, userId, conversationId, brandKit, businessProfile,
    workingDraft, contextSnapshot: context.context_snapshot,
    sacState, prefilled,
    emitSSE, mode, plan, planId,
    userMessage: userContent,
  };
  const tools = buildToolsForPhase(toolCtx, { phase, intent });

  // ── Stream ────────────────────────────────────────────────────────────
  let fullContent = "";
  let planDocument = null;
  let panelRequest = null;
  let intakeCardRequest = null;
  let lastAskUser = null;
  let tokens = { prompt: 0, completion: 0, total: 0 };
  const lastToolCalls = [];
  const lastToolResults = {};

  // Text-delta buffer. Surfacing tools that own the chat (`request_intake_card`,
  // `ask_user`) emit their narrative through `chat_reasoning`. The LLM is told
  // not to also write a free-form preamble, but it leaks anyway — producing
  // the "first sentence → blink → rest of message" two-part response and
  // numbers in the preamble that drift from the deterministic budget recco
  // the card displays. Buffering text-delta lets us drop that leak when a
  // `chat_reasoning`-bearing tool fires, and flush it untouched when no such
  // tool fires (pure converse / propose_plan_document turns). The frontend
  // reveal animation smooths a single end-of-turn chunk, so deferring emit
  // doesn't kill perceived streaming.
  let pendingText = "";
  let chatReasoningEmitted = false;
  // Captured when the LLM stream surfaces a provider error (rate limit,
  // billing, auth, etc.). Used after the loop to surface a user-readable
  // message in chat instead of the generic "I hit a snag" fallback.
  let streamErrorMessage = null;

  const validHistory = (history || []).filter((m) => m.content && m.content.trim());
  const recent = validHistory.slice(-30);

  // Messages-array prompt with Anthropic ephemeral cache control on the
  // static prefix. Two consecutive role:"system" messages get coalesced by
  // @ai-sdk/anthropic into a single system block with cache_control between
  // them, giving us a stable prefix cache (role + Meta best practices +
  // output format) and a turn-varying suffix (phase, draft, gaps).
  const messages = [
    {
      role: "system",
      content: staticPrefix,
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    },
    { role: "system", content: dynamicSuffix },
    ...recent.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userContent },
  ];

  // Intent-aware thinking budget. Plan-progress turns get the full 4000-token
  // reasoning window so the strategist can think through budget / audience
  // trade-offs. Read-only turns (educational / off_topic / plan_question)
  // drop to 1024 because they're answering a concept question, not making
  // a planning decision — extended thinking is wasted tokens + latency there.
  const thinkingBudgetTokens = isReadOnlyTurn || intent === "plan_question" ? 1024 : 4000;

  try {
    const { result } = streamTextWithFallback("chat", {
      messages, tools,
      maxSteps: 8, maxTokens: 16000,
      providerOptions: {
        anthropic: { thinking: { type: "enabled", budgetTokens: thinkingBudgetTokens } },
      },
    });

    for await (const part of result.fullStream) {
      if (part.type === "tool-call") {
        const phrase = TOOL_STATUS_PHRASES[part.toolName];
        if (phrase) emitSSE({ type: "thinking", step: phrase });
        const args = part.input || part.args || {};
        console.log("[strategist:tool:call]", part.toolName);
        console.dir(args, { depth: null, colors: true });
        lastToolCalls.push({ toolName: part.toolName, args });
      } else if (part.type === "tool-result") {
        const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
        lastToolResults[part.toolName] = output;
        try {
          const parsed = JSON.parse(output);
          if (part.toolName === "propose_plan_document" && parsed.plan_id) {
            planDocument = {
              plan_id: parsed.plan_id,
              plan_data: parsed.plan_data,
              campaign_entity_id: parsed.campaign_entity_id,
              campaign_name: parsed.campaign_name,
            };
            emitSSE({ type: "plan_document", data: planDocument });
            // Wipe metadata.working_draft on successful emit. active_plan_id is
            // stitched into metadata further down (with token totals).
            clearWorkingDraft(supabase, conversationId, userId, conversation?.metadata).catch(() => {});
            logEvent({
              level: "info", source: "strategist", eventType: "plan.emitted",
              message: "Strategist emitted plan",
              context: {
                conversation_id: conversationId, plan_id: parsed.plan_id,
                campaign_entity_id: parsed.campaign_entity_id, path: "strategist",
              },
              userId,
            }).catch(() => {});
          } else if (part.toolName === "request_panel" && parsed.panel_request) {
            panelRequest = parsed.panel_request;
          } else if (part.toolName === "request_intake_card" && parsed.intake_card_request) {
            intakeCardRequest = parsed.intake_card_request;
            if (parsed.chat_reasoning) {
              // Drop any buffered preamble text-delta — chat_reasoning is the
              // canonical chat for this turn. Keeping the preamble produces
              // the "Blot responded twice" bug (paraphrased duplicate) and
              // can leak hallucinated budget numbers that contradict the card.
              pendingText = "";
              chatReasoningEmitted = true;
              fullContent += (fullContent ? "\n\n" : "") + parsed.chat_reasoning;
              emitSSE({ type: "chunk", content: parsed.chat_reasoning });
            }
          } else if (part.toolName === "ask_user" && parsed.asked) {
            lastAskUser = part.input || part.args || null;
            if (parsed.chat_reasoning) {
              pendingText = "";
              chatReasoningEmitted = true;
              fullContent += (fullContent ? "\n\n" : "") + parsed.chat_reasoning;
              emitSSE({ type: "chunk", content: parsed.chat_reasoning });
            }
          }
        } catch (_) {}
      } else if (part.type === "tool-error") {
        const errMsg = part.error?.message || part.error?.toString() || JSON.stringify(part.error);
        console.error(`[strategist] tool-error in ${part.toolName}:`, errMsg);
        await logEvent({
          level: "error", source: "strategist", eventType: "tool.threw",
          message: `Tool ${part.toolName} threw: ${errMsg}`,
          context: { tool_name: part.toolName, conversation_id: conversationId, stack: part.error?.stack || null },
          userId,
        });
      } else if (part.type === "text-delta") {
        // Buffer instead of emitting live. If a `chat_reasoning`-bearing tool
        // fires (request_intake_card / ask_user), pendingText is dropped and
        // chat_reasoning becomes the chat. If no such tool fires by stream
        // end, pendingText is flushed as the message body.
        if (chatReasoningEmitted) {
          // Tool already provided the chat — discard any post-tool text-delta
          // (continuation leaks that would duplicate chat_reasoning).
          // Intentional no-op.
        } else {
          pendingText += part.text;
        }
      } else if (part.type === "error") {
        const errMsg = part.error?.message || JSON.stringify(part.error);
        console.error("[strategist] stream error:", errMsg);
        // Capture the FIRST error so the post-loop fallback can surface a
        // user-readable message. Subsequent errors (cascade failures during
        // multi-step retry) get logged but don't overwrite the root cause.
        if (!streamErrorMessage) streamErrorMessage = errMsg;
        await logEvent({
          level: "error", source: "strategist", eventType: "stream.error",
          message: errMsg, context: { conversation_id: conversationId }, userId,
        });
      }
    }

    const usage = await result.usage;
    tokens = {
      prompt: usage?.promptTokens || 0,
      completion: usage?.completionTokens || 0,
      total: usage?.totalTokens || 0,
    };

    // Flush any buffered text-delta when no chat_reasoning-bearing tool fired.
    // Pure converse turns and propose_plan_document turns rely on this — the
    // LLM's text IS the chat in those cases. Done before the fallback check
    // so its length-based gating (< 50 / < 300 chars) sees the real content.
    if (!chatReasoningEmitted && pendingText) {
      fullContent += (fullContent ? "\n\n" : "") + pendingText;
      emitSSE({ type: "chunk", content: pendingText });
      pendingText = "";
    }

    // ── Multi-step fallback (kept from Path B) ─────────────────────────
    const hasUsefulEndState = !!planDocument || !!panelRequest || !!intakeCardRequest || !!lastAskUser;
    // On the intro-summary turn the contract is pure narrative — no tools
    // expected. The fallback's continuation directives force tool calls,
    // which would directly contradict the intro directive and re-trigger
    // the cross-instruction failure. Only fall back here if the LLM produced
    // truly nothing (< 30 chars), to recover from a stalled stream.
    const needsFallback = shouldEmitIntroSummary
      ? fullContent.trim().length < 30
      : hasUsefulEndState
        ? fullContent.trim().length < 50
        : fullContent.trim().length < 300;

    if (needsFallback) {
      // Snapshot pre-fallback state so we can decide what to do with the
      // fallback's chat_reasoning vs text-delta:
      //   - originalHadCard: original stream surfaced a card already → fallback
      //     text/reasoning is duplicate; suppress.
      //   - originalContent.length >= 50 BUT originalHadCard === false: original
      //     produced text but missed the card (this is the "I can't recommend"
      //     bug). When fallback surfaces a card with chat_reasoning that DOES
      //     match it, REPLACE the original text — otherwise user sees
      //     contradictory chat + card.
      const preFallbackContentLength = fullContent.trim().length;
      const originalHadCard = !!planDocument || !!panelRequest || !!intakeCardRequest || !!lastAskUser;
      const preFallbackContent = fullContent;
      console.warn(`[strategist] multi-step fallback triggered (tools: ${lastToolCalls.map(t => t.toolName).join(", ") || "none"}, content: ${preFallbackContentLength} chars, originalHadCard: ${originalHadCard})`);
      try {
        const toolResultContext = lastToolCalls.length > 0
          ? lastToolCalls.map((tc) => {
              const res = lastToolResults[tc.toolName] || "{}";
              return `${tc.toolName}(${JSON.stringify(tc.args).slice(0, 500)}): ${res}`;
            }).join("\n\n")
          : "(none — you called no tools; you stopped mid-sentence)";
        const preamble = fullContent.trim()
          ? `\n\n[ALREADY SENT TO USER — DO NOT RESTATE OR PARAPHRASE]\n"""${fullContent.trim()}"""\n\nThe user has ALREADY READ the text above. Your continuation must add ONLY NEW information. Anti-repetition rules:\n- Do NOT re-acknowledge values the user provided ("Perfect — AOV $X" / "The user has set Y").\n- Do NOT re-cite break-even, target CPA, AOV, or margin if they appear in the text above.\n- Do NOT restart with a transition like "Now I'll..." — pick up at the next missing piece directly.\n- If the missing piece is a card surfacing, your continuation should be the brief 2-3 sentence framing for the card, NOT a recap.`
          : "";
        const alreadyHasCard = !!planDocument || !!panelRequest || !!intakeCardRequest || !!lastAskUser;
        // Phase-aware fallback. plan_review with no hard_gaps is a special
        // case: the model should propose the plan, NOT invent a new card. In
        // earlier dogfood the LLM hit this state and hallucinated a sub_niche
        // card on a non-regulated industry (ski-wax / Fitness & Sports), so
        // we close the loophole here AND in the request_intake_card tool.
        const noGapsRemain = gaps.hard.length === 0 && gaps.soft.length === 0;
        const planReadyToPropose = phase === "plan_review" && noGapsRemain;
        const warningsReviewPending = phase === "warnings_review" && gaps.hard.length === 0;
        // Detect "acknowledge_warnings just fired this turn" — the LLM
        // recognized the user's acceptance and persisted warnings_acknowledged_at
        // BUT then stalled without writing chat. The phase variable here is
        // STALE (computed at turn start, before the tool ran) — it still says
        // "warnings_review" even though the warnings are now acknowledged.
        // We can't re-derive phase mid-turn without re-reading working_draft
        // from the DB, so we special-case this state directly.
        const justAcknowledgedWarnings = lastToolCalls.some((t) => t.toolName === "acknowledge_warnings");
        let continuationDirective;
        if (alreadyHasCard) {
          continuationDirective = `[CONTINUATION — WRITE THE EXPLANATION TEXT NOW]\nYou surfaced a card but didn't write the accompanying explanation.\n\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nRequired: 2-4 sentences explaining what you found and what's needed. No more tool calls. Markdown allowed.`;
        } else if (justAcknowledgedWarnings) {
          // The user accepted the warnings; warnings_acknowledged_at is now
          // persisted in working_draft. The phase will derive to plan_review
          // on the NEXT turn, where commit_propose becomes available. For
          // THIS turn, the registry still has warnings_review tools (no
          // commit_propose), so the LLM CANNOT transition to emit here —
          // the only safe action is plain chat text that primes the user
          // for the next step. Re-surfacing budget_schedule (the previous
          // failure mode) would loop the user back to a submitted card.
          continuationDirective = `[CONTINUATION — ACKNOWLEDGE + STAGE THE NEXT STEP, NO TOOL CALLS]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nThe user just accepted the warning(s) and you correctly called acknowledge_warnings. DO NOT call any further tool this turn:\n  - DO NOT call request_intake_card (every HARD input is already captured — re-surfacing budget, audience, or product would loop the user back to a submitted card; this is the bug we are explicitly preventing).\n  - DO NOT call propose_plan_document (that's an emit-phase tool, not available now).\n  - DO NOT call commit_propose (locked in warnings_review; only available next turn once phase derives to plan_review).\n  - DO NOT call any update_* tool.\n\nRequired: write 2-3 short sentences of plain markdown. Confirm the acknowledgement, name the next user action, stop. Example shape:\n  "Acknowledged — running with the projected $X CPA. Plan is staged with [delivery type] and [optimization event]. Say 'commit' or 'push' to lock it in and review the full plan brief."\n  Substitute real values from working_draft / decision_context where available. No re-articulating the warning. No bullet lists of refinement options (the user already chose).`;
        } else if (planReadyToPropose) {
          // Phase is plan_review with no remaining gaps. TWO sub-scenarios reach
          // this branch and they need OPPOSITE actions, so the directive
          // hands the disambiguation to the LLM rather than locking in one
          // path:
          //   (a) First-turn-in-review: user just submitted a card (budget,
          //       customer_list, geo, etc.) and the synthetic trigger message
          //       (e.g. "Set budget to $X/daily, 7-day max review, ...") is
          //       this turn's user message. The user has NOT explicitly
          //       assented — calling commit_propose here would auto-commit
          //       without their say-so. Correct action: write a review
          //       preamble pointing them at the card.
          //   (b) Subsequent assent turn: user typed "push", "commit", "go",
          //       "looks good", etc. NOW commit_propose is correct.
          // Previous version of this directive forced commit_propose in both
          // cases — that produced the "auto-commit on budget submit" bug.
          continuationDirective = `[CONTINUATION — DECIDE BETWEEN PREAMBLE OR COMMIT]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is plan_review. No hard gaps, no pending warnings. The review card will render automatically with the plan summary; your job is the chat that accompanies it.\n\nLook at the user's most recent message and pick ONE of two paths:\n\nPATH A — SYNTHETIC RECEIPT (most common when first entering plan_review):\nIf the message reads like an intake-submit confirmation receipt — examples: "Set budget to $X/daily, N-day max review[, starting YYYY-MM-DD].", "Customer list locked in.", "Cold prospecting confirmed — proceeding without past-buyer exclusion.", "Targeting <country>.", "Locked in pixel <id>.", "Set product economics: ...", "Locked in this product. Continue planning." — then this is a SYSTEM RECEIPT, not user assent. The corresponding field is already persisted with a fresh timestamp; the user has not yet said "go".\n  - DO NOT call commit_propose (the user has not explicitly assented).\n  - DO NOT call extract_budget_intent (the budget is locked via budget_intent.confirmed_at; re-extracting is a no-op that empties your turn).\n  - DO NOT call any update_* tool (no refinement was requested).\n  - DO NOT call request_intake_card (every HARD input is captured).\n  - Required: write 2-3 short sentences of plain markdown inviting review. Example: "Plan ready for your review — see the card below. The plan is sized around your $X/day budget with <optimization_event> as the optimization signal. Tweak any field by chatting (e.g. \\"change budget to $80\\"), or say \\"commit\\" to send it to Meta." Substitute real values from working_draft and decision_context.\n\nPATH B — EXPLICIT ASSENT:\nIf the user's message is short and definitive — "yes", "commit", "push", "go", "ship it", "looks good", "ok let's run it", "send it" — then call commit_propose. That flips the plan to committed state; the next turn derives phase=emit and propose_plan_document fires there. DO NOT call propose_plan_document directly (wrong phase). After the tool call, write 2-3 sentences confirming the commit and naming what happens next (e.g. "Plan committed. Generating the brief now — it'll appear in the panel and as a campaign card.").\n\nIf the message is ambiguous (e.g. a refinement instruction like "change budget to $80"), default to PATH A — write the preamble. The user can then either re-state their refinement or confirm intent next turn. Calling commit_propose on a refinement would be a worse failure (skips the user's intended change).`;
        } else if (warningsReviewPending) {
          // All hard inputs filled; soft warning(s) pending acknowledgement.
          // The right surface is plain chat text — articulate the warning,
          // cite the math, and ask the user to refine or proceed. The user
          // accepting triggers acknowledge_warnings on a LATER turn; refining
          // triggers an update_* call. Surfacing another intake card here
          // produces the "loops back to budget" bug seen in dogfood.
          continuationDirective = `[CONTINUATION — ARTICULATE THE WARNING IN CHAT, NO CARD]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is warnings_review. All HARD inputs are filled. There is at least one SOFT warning pending the user's acknowledgement (see blot_decisions.soft_warnings).\n\nDO NOT call request_intake_card. DO NOT call propose_plan_document. DO NOT call ask_user. The budget, schedule, audience, and product are already captured — re-asking for any of them is the bug we are explicitly preventing here.\n\nRequired: write 3-6 sentences of consultant chat in plain markdown. Lead with the warning (e.g. "Heads up — projected $X vs $Y break-even"). Cite the math behind the number. Then offer 2-3 concrete ways to refine (raise AOV, change product, accept the risk) and ask the user which they want. No tool calls. The user's NEXT message will either accept (then a later turn calls acknowledge_warnings) or refine (then a later turn calls update_*).`;
        } else {
          continuationDirective = `[CONTINUATION — FINISH THE TURN NOW]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nData-fetch tools are no longer available, but SURFACING tools still are: request_intake_card (for next HARD gap), ask_user (rare), propose_plan_document (emit phase only).\n\nRequired: ONE surfacing tool call (matched to the next [GAP] above) PLUS 2-4 sentences of consultant-style chat (call → math → next step). If [GAPS] is empty and phase is plan_review, call propose_plan_document instead — never fabricate a gap.`;
        }
        // Retry messages reuse the same cached static prefix; the continuation
        // directive appends to the dynamic suffix. This preserves the cache
        // hit on the prefix even on retry (saves 500-1500ms on the second
        // round-trip).
        const retryDynamicSuffix = `${dynamicSuffix}\n\n${continuationDirective}`;
        const retryMessages = [
          {
            role: "system",
            content: staticPrefix,
            providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
          },
          { role: "system", content: retryDynamicSuffix },
          ...recent.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: userContent },
        ];

        const fallbackTools = buildFallbackToolsForPhase(toolCtx, { phase, intent });
        const { result: retryResult } = streamTextWithFallback("chat", {
          messages: retryMessages, tools: fallbackTools,
          // 3 steps so the LLM can recover from a single tool rejection
          // (e.g. budget_schedule rejected because profitable=false → retry
          // with ask_user). Was 2 → fallback ran out of steps after rejection.
          maxSteps: 3, maxTokens: 8000,
          providerOptions: {
            anthropic: { thinking: { type: "enabled", budgetTokens: thinkingBudgetTokens } },
          },
        });
        // Fallback buffer mirrors the main-loop pattern: collect text-delta
        // and only flush it if no chat_reasoning fires AND the existing
        // emission gate (preFallbackContentLength < 50) allows it.
        let fallbackPendingText = "";
        let fallbackChatReasoningEmitted = false;
        for await (const retryPart of retryResult.fullStream) {
          if (retryPart.type === "tool-call") {
            const phrase = TOOL_STATUS_PHRASES[retryPart.toolName];
            if (phrase) emitSSE({ type: "thinking", step: phrase });
            const args = retryPart.input || retryPart.args || {};
            console.log("[strategist:tool:call:fallback]", retryPart.toolName);
            console.dir(args, { depth: null, colors: true });
            lastToolCalls.push({ toolName: retryPart.toolName, args });
          } else if (retryPart.type === "tool-result") {
            const output = typeof retryPart.output === "string" ? retryPart.output : JSON.stringify(retryPart.output);
            lastToolResults[retryPart.toolName] = output;
            try {
              const parsed = JSON.parse(output);
              if (retryPart.toolName === "propose_plan_document" && parsed.plan_id) {
                planDocument = { plan_id: parsed.plan_id, plan_data: parsed.plan_data, campaign_entity_id: parsed.campaign_entity_id, campaign_name: parsed.campaign_name };
                emitSSE({ type: "plan_document", data: planDocument });
              } else if (retryPart.toolName === "request_panel" && parsed.panel_request) {
                panelRequest = parsed.panel_request;
              } else if (retryPart.toolName === "request_intake_card" && parsed.intake_card_request) {
                intakeCardRequest = parsed.intake_card_request;
                // Append fallback's chat_reasoning when:
                //   (a) original stream stalled with <50 chars (truly empty), OR
                //   (b) original stream produced text but DID NOT surface a card
                //       (originalHadCard === false). In that case the original
                //       text is likely contradictory ("I can't recommend...")
                //       and the fallback's reasoning is what matches the card.
                // Suppress only when original ALREADY surfaced a card — that's
                // the duplicate-response case.
                if (parsed.chat_reasoning && (preFallbackContentLength < 50 || !originalHadCard)) {
                  fallbackPendingText = "";
                  fallbackChatReasoningEmitted = true;
                  fullContent += (fullContent ? "\n\n" : "") + parsed.chat_reasoning;
                  emitSSE({ type: "chunk", content: parsed.chat_reasoning });
                }
              } else if (retryPart.toolName === "ask_user" && parsed.asked) {
                lastAskUser = retryPart.input || retryPart.args || null;
                if (parsed.chat_reasoning && (preFallbackContentLength < 50 || !originalHadCard)) {
                  fallbackPendingText = "";
                  fallbackChatReasoningEmitted = true;
                  fullContent += (fullContent ? "\n\n" : "") + parsed.chat_reasoning;
                  emitSSE({ type: "chunk", content: parsed.chat_reasoning });
                }
              }
            } catch (_) {}
          } else if (retryPart.type === "text-delta") {
            // Buffer fallback text-delta. Two layered guards apply on flush:
            //   1. preFallbackContentLength < 50 — same gate as before; if the
            //      original stream produced ≥ 50 chars, the fallback's text
            //      duplicates what's on screen.
            //   2. !fallbackChatReasoningEmitted — if a chat_reasoning-bearing
            //      tool fires in fallback, that becomes the chat and any
            //      preamble text-delta is the same dual-emission leak as the
            //      main loop.
            if (preFallbackContentLength < 50 && !fallbackChatReasoningEmitted) {
              fallbackPendingText += retryPart.text;
            }
          }
        }
        if (!fallbackChatReasoningEmitted && fallbackPendingText && preFallbackContentLength < 50) {
          fullContent += fallbackPendingText;
          emitSSE({ type: "chunk", content: fallbackPendingText });
          fallbackPendingText = "";
        }
        const retryUsage = await retryResult.usage;
        tokens.prompt += retryUsage?.promptTokens || 0;
        tokens.completion += retryUsage?.completionTokens || 0;
        tokens.total += retryUsage?.totalTokens || 0;
      } catch (retryErr) {
        console.error("[strategist] continuation fallback failed:", retryErr.message);
      }
    }

    const stillEmpty = !fullContent.trim() && !planDocument && !panelRequest && !intakeCardRequest && !lastAskUser;
    // Suppress profitability recovery when the user JUST acknowledged the
    // warning this turn — re-articulating the same warning AFTER the user
    // explicitly accepted it is the "warning loop" bug (user sees the same
    // unprofitability message twice in a row, types "push" again, and
    // re-enters the budget loop). The acknowledged path's correct output is
    // a brief "Acknowledged — plan ready" line, which the fallback's
    // justAcknowledgedWarnings branch already produces; if that branch also
    // somehow yields empty content, we'd rather show no chat than the
    // confusing re-articulation.
    const acknowledgedThisTurn = lastToolCalls.some((t) => t.toolName === "acknowledge_warnings");
    if (stillEmpty && !acknowledgedThisTurn) {
      // Deterministic profitability recovery: when budget_recommendation flags
      // profitable=false AND the LLM failed to surface either a card or
      // ask_user (likely because it kept retrying budget_schedule and got
      // gate-rejected until maxSteps ran out), compose the profitability
      // response ourselves. Guarantees the user always gets meaningful chat
      // when the plan is structurally unprofitable, not the generic snag
      // message that triggers the frontend "Failed to fetch" path.
      const rec = workingDraft?.blot_decisions?.budget_recommendation;
      const productId = workingDraft?.user_inputs?.product_id_choice;
      const products = context?.context_snapshot?.business?.products || [];
      const product = productId ? products.find((p) => p.id === productId || p.shopify_product_id === productId) : null;
      if (rec && rec.profitable === false && rec.projected_cpa_cents != null && rec.break_even_cpa_cents != null) {
        console.warn("[strategist] empty response — applying deterministic profitability recovery");
        const composed = composeProfitabilityResponse({ rec, product, products });
        fullContent = composed;
        emitSSE({ type: "chunk", content: composed });
        // Synthesize an ask_user signal so the persisted message has the right
        // metadata shape — downstream UI doesn't render anything special for
        // ask_user beyond the chat text, so this is purely so analytics +
        // the empty-response gate don't fire downstream.
        lastAskUser = {
          question: "Want to push through and size the budget anyway, or fix one of these first?",
          why_asking: "Profitability flag surfaced — user has the call.",
        };
        await logEvent({
          level: "info", source: "strategist", eventType: "profitability.deterministic_recovery",
          message: "Deterministic profitability response emitted (LLM failed to surface)",
          context: {
            conversation_id: conversationId,
            projected_cpa_cents: rec.projected_cpa_cents,
            break_even_cpa_cents: rec.break_even_cpa_cents,
            tool_calls: lastToolCalls.map(t => t.toolName),
          },
          userId,
        }).catch(() => {});
      } else {
        // Prefer the captured stream error (provider billing / rate-limit /
        // auth) over the generic "I hit a snag" message — the user can
        // actually act on those. Falls through to the generic message when
        // the LLM merely produced no tokens with no error attached.
        const userFacing = streamErrorMessage
          ? formatProviderErrorForChat(streamErrorMessage)
          : "I hit a snag finishing that response. Tell me one more time what you want to run a campaign for, and I'll start fresh.";
        console.error("[strategist] empty response after fallback", { streamErrorMessage });
        fullContent = userFacing;
        emitSSE({ type: "chunk", content: userFacing });
        await logEvent({
          level: "warn", source: "strategist", eventType: "run.empty_response",
          message: streamErrorMessage || "Strategist returned no content after fallback",
          context: { conversation_id: conversationId, tool_calls: lastToolCalls.map(t => t.toolName), stream_error: streamErrorMessage || null },
          userId,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.error("[strategist] run failed:", err.message);
    await logEvent({
      level: "error", source: "strategist", eventType: "run.failed",
      message: `Strategist run failed: ${err.message}`,
      context: { conversation_id: conversationId, stack: err.stack || null }, userId,
    });
    fullContent = formatProviderErrorForChat(err.message || String(err));
    emitSSE({ type: "chunk", content: fullContent });
  }

  fullContent = stripXmlFromContent(fullContent);
  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

  // Re-read draft after the turn (update_* tools may have advanced state).
  let finalDraft = await readWorkingDraft(supabase, conversationId, userId);

  // Merge in-memory blot_decisions onto the DB-loaded draft. The DB read only
  // sees what update_* tools wrote (user_inputs side-effects) — it does NOT
  // see this turn's freshly-computed proposed_plan, decision_context, sac_state,
  // or budget_recommendation. Without this merge, finalPhase derives to "gather
  // — no_proposed_plan" even though a plan exists in memory, the review card
  // never renders, and the next turn's bootstrap loses the plan entirely (the
  // only reason "things eventually work" is that llmPlanGenerator re-articulates
  // from scratch every qualifying turn — wasteful and racy).
  if (finalDraft && workingDraft?.blot_decisions) {
    finalDraft = {
      ...finalDraft,
      blot_decisions: {
        ...(finalDraft.blot_decisions || {}),
        ...workingDraft.blot_decisions,
      },
    };
  }

  // Recompute budget_recommendation + budget_strategy from POST-tool state.
  // Required because extract_budget_intent writes signals during the LLM
  // step; the strategy computed in steps ④-⑤ above predates those writes.
  // Without this re-pass, the merged card surfaces with "default" case
  // even when the user just stated a daily / total / deadline this turn.
  //
  // Skipped on read-only turns — those don't run extract_budget_intent or
  // any update_* tool (the system prompt forbids it), so the pre-tool
  // budgetRec (which is null on those turns) stays correct.
  if (finalDraft && !isReadOnlyTurn) {
    // Same async invocation as the main pass — cache + cacheUpdates threaded
    // so post-tool recompute also benefits from cache + persists writes.
    const freshBudgetRec = await computeBudgetRecommendation({
      workingDraft: finalDraft,
      contextSnapshot: context.context_snapshot,
      cache: conversation?.metadata?.strategist_cache || {},
      cacheUpdates: strategistCacheUpdates,
      supabase, userId,
    });
    let freshBudgetStrategy = null;
    if (freshBudgetRec) {
      freshBudgetStrategy = computeBudgetStrategy({
        workingDraft: finalDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: freshBudgetRec,
        extracted: pickExtraction(finalDraft),
      });
    }
    finalDraft = {
      ...finalDraft,
      blot_decisions: {
        ...(finalDraft.blot_decisions || {}),
        ...(freshBudgetRec ? { budget_recommendation: freshBudgetRec } : {}),
        ...(freshBudgetStrategy ? { budget_strategy: freshBudgetStrategy } : {}),
      },
    };
  }

  // Compute soft warnings deterministically when draft has enough state.
  // Idempotent — recomputes every turn so refinements update warning set.
  let warningsChanged = false;
  if (finalDraft) {
    const softWarnings = computeSoftWarnings({
      draft: finalDraft,
      contextSnapshot: context.context_snapshot,
      objective: `OUTCOME_${objective}`,
    });
    const existing = finalDraft.blot_decisions?.soft_warnings || [];
    if (!warningsEqual(existing, softWarnings)) {
      finalDraft = {
        ...finalDraft,
        blot_decisions: { ...(finalDraft.blot_decisions || {}), soft_warnings: softWarnings },
        updated_at: new Date().toISOString(),
      };
      warningsChanged = true;
    }
  }

  // Persist finalDraft at end of every turn so blot_decisions (proposed_plan,
  // decision_context, sac_state, budget_recommendation, soft_warnings) survive
  // to the next turn. Previously gated on `warningsChanged`, which meant a
  // stable-warning turn (e.g. the acknowledge_warnings turn) lost the
  // freshly-computed proposed_plan — phase regressed to "gather" and the
  // review card never rendered.
  //
  // Re-read metadata fresh so we don't clobber strategist_cache / other
  // fields written by a concurrent intake-submit during this turn.
  if (finalDraft) {
    try {
      const { data: freshConv } = await supabase
        .from("conversations").select("metadata")
        .eq("id", conversationId).eq("user_id", userId).maybeSingle();
      const freshMeta = freshConv?.metadata || {};
      await supabase.from("conversations")
        .update({ metadata: { ...freshMeta, working_draft: finalDraft } })
        .eq("id", conversationId).eq("user_id", userId);
    } catch (e) {
      console.warn("[strategist] end-of-turn draft persist failed:", e.message);
    }
  }

  // ── Persist strategist cache updates (delta-poll bookmarks, AI Call A/B
  // outputs, last_user_message_at) ─────────────────────────────────────
  // Stamp this turn's user-message timestamp so the NEXT turn's idle-gap
  // detector knows when the user last spoke. Persist via the same merge-safe
  // helper that loadStrategistContext uses; both writes coexist on
  // metadata.strategist_cache without colliding (different keys).
  //
  // Await the backgrounded delta-poll FIRST — its bookmarks live in the same
  // `strategistCacheUpdates` bag and must land before we persist. In the
  // common case (no delta-poll or poll already finished during the stream)
  // this is a synchronous no-op.
  try { await deltaPollPromise; } catch (_) { /* errors already logged in branch */ }
  strategistCacheUpdates.last_user_message_at = new Date().toISOString();
  // Lock in the intro-summary flag once we've actually delivered a response
  // for the turn the prompt asked for it. Empty/error turns leave the flag
  // unset so a retry still gets the summary.
  if (shouldEmitIntroSummary && fullContent && fullContent.trim()) {
    strategistCacheUpdates.intro_summary_shown = true;
  }
  if (Object.keys(strategistCacheUpdates).length > 0) {
    persistCacheUpdates(supabase, conversationId, userId, strategistCacheUpdates)
      .catch((e) => console.warn("[strategist] strategistCacheUpdates persist failed:", e.message));
  }

  const finalPhase = finalDraft ? derivePhaseFn(finalDraft, context.context_snapshot) : phase;
  const reviewCardData = finalPhase === "plan_review"
    ? buildReviewCardData(finalDraft, context.context_snapshot)
    : null;

  // Enrich intake card request with prefill from context_snapshot so the
  // wrapper component doesn't need a follow-up fetch. Card-type-specific:
  // brand_economics needs the chosen product + brand_kit AOV/margin defaults.
  const enrichedIntakeCard = intakeCardRequest
    ? enrichIntakeCardRequest(intakeCardRequest, context.context_snapshot, finalDraft || workingDraft)
    : null;

  console.log("[strategist:turn:end]");
  console.dir({
    tools_called: lastToolCalls.map((t) => t.toolName),
    phase_after: finalPhase,
    plan_emitted: !!planDocument,
    panel_request: !!panelRequest,
    intake_card: enrichedIntakeCard?.card_type || null,
    ask_user: !!lastAskUser,
    review_card_rendered: !!reviewCardData,
    response_chars: fullContent.length,
    tokens_total: tokens.total,
  }, { depth: null, colors: true });

  const messageMetadata = {
    mode, path: "strategist", phase: finalPhase, intent,
    ...(planDocument && {
      plan_id: planDocument.plan_id, plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id, campaign_name: planDocument.campaign_name,
    }),
    ...(panelRequest && { panel_request: panelRequest }),
    ...(enrichedIntakeCard && { intake_card_request: enrichedIntakeCard }),
    ...(lastAskUser && { ask_user: lastAskUser }),
    ...(reviewCardData && { review_card_data: reviewCardData }),
  };

  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId, role: "assistant",
    content: fullContent,
    tokens_prompt: tokens.prompt, tokens_completion: tokens.completion, tokens_total: tokens.total,
    created_at: new Date().toISOString(), metadata: messageMetadata,
  };

  safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`));
  try { controller.close(); } catch (_) {}

  // Persist message + bump conversation totals.
  supabase.from("chat_messages").insert({
    conversation_id: conversationId, role: "assistant", content: fullContent,
    tokens_prompt: tokens.prompt, tokens_completion: tokens.completion, tokens_total: tokens.total,
    metadata: messageMetadata,
  }).select().single().then(({ error }) => {
    if (error) console.error("[strategist] persist message failed:", error);
  });

  // ── Token + metadata persistence ──────────────────────────────────────
  //
  // Token bump: hits the dedicated `total_tokens` column. Independent of
  // the metadata JSONB column, no concurrent-writer hazard. Fire-and-forget.
  //
  // Metadata JSONB writes are scoped tightly to avoid the race that was
  // wiping working_draft.user_inputs between turns:
  //   - On emit: tight read → set active_plan_id + clear working_draft → write.
  //     Awaited, single round-trip. Race window negligible because no further
  //     intake-submit fires after the user clicked Propose.
  //   - On non-emit: SKIP the metadata write entirely. The fields we'd write
  //     (last_path, etc.) are dead-letter — not read anywhere — so the only
  //     thing the old code accomplished was clobbering concurrent
  //     intake-submit / update_* tool writes.
  supabase.from("conversations").update({
    total_tokens: (conversation?.total_tokens ?? 0) + tokens.total,
    updated_at: new Date().toISOString(),
  }).eq("id", conversationId).then(() => {});

  if (planDocument?.plan_id) {
    try {
      const { data: freshConv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", conversationId)
        .eq("user_id", userId)
        .maybeSingle();
      const freshMeta = freshConv?.metadata || conversation?.metadata || {};
      const updatedMeta = {
        ...freshMeta,
        active_plan_id: planDocument.plan_id,
        working_draft: null,
      };
      await supabase.from("conversations")
        .update({ metadata: updatedMeta })
        .eq("id", conversationId)
        .eq("user_id", userId);
    } catch (e) {
      console.warn("[strategist] emit metadata write failed:", e.message);
    }
  }
}

// ── helpers ──────────────────────────────────────────────────────────────
// persistWorkingDraft / buildReviewCardData / enrichIntakeCardRequest /
// composeProfitabilityResponse moved to ./sharedHelpers — also consumed by
// the deterministic synthetic-trigger handler.

async function clearWorkingDraft(supabase, conversationId, userId, baseMeta) {
  const meta = { ...(baseMeta || {}), working_draft: null };
  await supabase
    .from("conversations")
    .update({ metadata: meta })
    .eq("id", conversationId)
    .eq("user_id", userId);
}

async function readWorkingDraft(supabase, conversationId, userId) {
  try {
    const { data } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    return data?.metadata?.working_draft || null;
  } catch (_) {
    return null;
  }
}

/**
 * Compose the deterministic profitability response when the LLM fails to
 * surface ask_user / a card and profitable=false.
 *
 * Fallback only — the happy path now goes through request_intake_card with
 * the profitability flag woven into chat_reasoning (see PROFITABILITY BLOCK
 * in systemPrompt.js). This composer fires when the LLM produced empty
 * content; it ships text-only (no card) so the user at least sees the
 * reasoning and the question.
 *
 * Output shape:
 *   Para 1: bold profitability lead — projected vs break-even, loss/sale
 *   Para 2: three markdown bullets framed as considerations (raise AOV /
 *           raise margin / pick product), with concrete targets computed
 *           from rec and catalog alternatives when available
 *   Para 3: soft return question — "push through or fix one of these first?"
 */
/**
 * Translate a raw provider/API error message into a user-readable chat
 * response. The strategist hits the LLM provider directly, so failures
 * surface here as opaque "AI_APICallError"-style strings — pattern-match
 * the well-known classes (billing, rate limit, auth, model overload,
 * timeout) and respond with something the user can actually act on.
 *
 * Falls through to a generic "Want me to try again?" when the error
 * doesn't match any known pattern.
 */
function formatProviderErrorForChat(rawMessage) {
  const msg = String(rawMessage || "").toLowerCase();

  if (/credit balance|insufficient.*credit|billing|payment required|requires payment/i.test(msg)) {
    return "Blot's AI provider is out of credit. The team has been notified — please refresh in a few minutes, or message support if it persists.";
  }
  if (/rate limit|too many requests|429/i.test(msg)) {
    return "I'm getting rate-limited by the AI provider right now. Give me ~30 seconds and try again.";
  }
  if (/invalid.*api.*key|authentication|unauthorized|401|403/i.test(msg)) {
    return "Blot's AI connection is misconfigured. The team has been notified — try again shortly.";
  }
  if (/overloaded|service unavailable|503|upstream|provider/i.test(msg)) {
    return "The AI provider is overloaded right now. Try again in a moment.";
  }
  if (/timeout|timed out|deadline exceeded/i.test(msg)) {
    return "That took too long to respond. Try again — usually a one-shot blip.";
  }
  if (/context.*length|maximum.*context|too long/i.test(msg)) {
    return "This conversation got too long for me to process in one turn. Start a new chat to continue.";
  }
  return "I ran into an issue talking to the AI provider. Want me to try again?";
}

/** Shallow equality check on warning lists — avoids unnecessary writes. */
function warningsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].source !== b[i].source || a[i].severity !== b[i].severity || a[i].message !== b[i].message) {
      return false;
    }
  }
  return true;
}

// enrichIntakeCardRequest and buildReviewCardData moved to ./sharedHelpers

/**
 * Pick the speculative extraction to feed the strategy classifier — only
 * when it's NEWER than the user's last confirmed card submit. Encodes the
 * "explicit submit beats stale chat speculation" rule at one site so every
 * caller of computeBudgetStrategy gets it for free.
 *
 * Returns null when:
 *   - no extraction exists
 *   - extraction exists but confirmed_at is newer (user committed since the
 *     speculative chat → stale signals stay shelved)
 *
 * Returns the extracted shape when extraction is genuinely fresh — i.e.
 * user said something new in chat AFTER their last card click, and hasn't
 * confirmed it yet.
 */
function pickExtraction(draft) {
  const be = draft?.user_inputs?.budget_extraction || null;
  if (!be?.persisted_at) return null;
  const confirmedAt = draft?.user_inputs?.budget_intent?.confirmed_at;
  if (confirmedAt && new Date(be.persisted_at) <= new Date(confirmedAt)) {
    return null;
  }
  return {
    stated_daily_cents: be.stated_daily_cents ?? null,
    stated_total_cents: be.stated_total_cents ?? null,
    stated_period: be.stated_period ?? null,
    stated_duration_days: be.stated_duration_days ?? null,
    stated_deadline: be.stated_deadline ?? null,
    stated_volume_target: be.stated_volume_target ?? null,
    stated_roas_target: be.stated_roas_target ?? null,
    stated_cpa_cap_cents: be.stated_cpa_cap_cents ?? null,
    stated_vague_descriptor: be.stated_vague_descriptor ?? null,
    stated_conditional: be.stated_conditional ?? null,
  };
}
