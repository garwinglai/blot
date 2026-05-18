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
import { buildStrategistPromptParts, buildIntroSetupCardPayload } from "./systemPrompt";
import { buildRecommendations } from "./buildRecommendations";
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
import { buildDecisionNotes } from "@/lib/ads/plan/llmPlanToPlanData";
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
  enrichIntakeCardRequest,
  clearAudienceDefault,
  buildFunnelCardPayload,
  fusedEmitPlanDocument,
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
  acknowledge_recommendations: "",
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

  // ── Pre-LLM ack + initial thinking step (first-turn UX) ───────────────
  // Cold path on first turn is ~10-15s. The user wants two things visible
  // at once during that wait:
  //   (a) an immediate text bubble acknowledging the request,
  //   (b) the ThinkingIndicator (Blot mascot + cycling phrases) below it.
  //
  // We emit the ack as a NEW SSE event type ("ack"), not a "chunk". The
  // frontend tracks ackContent separately from streamingContent, so the
  // ThinkingIndicator's "streamingContent empty" gate stays valid and the
  // indicator hangs below the ack bubble until the LLM actually streams.
  //
  // The ack text seeds fullContent below so the persisted assistant message
  // reads the same as what the user saw.
  const strategistCache = conversation?.metadata?.strategist_cache || {};
  const hasPriorAssistant = (history || []).some((m) => m.role === "assistant" && (m.content || "").trim());
  const isLikelyIntroTurn = !strategistCache.intro_summary_shown && !hasPriorAssistant;
  // Thin path: drop the hardcoded "Let me analyze..." ack — it conflicts
  // with the OPENER PRINCIPLE (acknowledge the user's intent IN the real
  // LLM response, no AI-assistant filler bubbles). The ThinkingIndicator
  // below carries the "I'm working" UX during the 15-20s wait.
  // Legacy path keeps the ack so existing UX is unchanged.
  const useThinAckBehavior = process.env.STRATEGIST_PROMPT_THIN === "true";
  const ackText = (isLikelyIntroTurn && !useThinAckBehavior)
    ? "Got it. Let me analyze your brand and products first."
    : "";
  if (ackText) {
    emitSSE({ type: "ack", content: ackText });
  }
  emitSSE({
    type: "thinking",
    step: isLikelyIntroTurn
      ? "Reading your brand kit, products, and account setup..."
      : "Reading what I know about your business...",
  });

  // ── Strategist cache + delta-poll (backgrounded) ──────────────────────
  // We own a single `strategistCacheUpdates` bag for this turn. Every
  // strategist-internal write goes here and gets persisted at the end.
  // The bag is also passed to relevanceMatcher / funnelEstimator inside
  // computeBudgetRecommendation so AI calls cache through it.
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

  // Derive a "chosen product" hint BEFORE context load. Two sources, in
  // order of authority:
  //   1. This turn's @-mention (mentions.products[0]) — a fresh @-mention
  //      means the user is switching products; we must load the new
  //      product's snapshot, not the stale prior choice.
  //   2. Prior working_draft.user_inputs.product_id_choice (locked-in
  //      pick from a previous turn) — used when no @-mention this turn.
  // When set, loadProducts fetches ONLY that product row instead of the
  // top-30 catalog + N signed asset URLs. Big win on the first turn after
  // @-mention; downstream consumers (gap classifier, prompt rendering) all
  // work fine with a 1-element products array.
  const priorProductChoice = conversation?.metadata?.working_draft?.user_inputs?.product_id_choice || null;
  const mentionedProductsEarly = Array.isArray(mentions?.products) ? mentions.products : [];
  // Single @-mention → use it as the snapshot hint (overrides prior). Multiple
  // @-mentions → skip the hint so the catalog loader fetches the top-30 and
  // both products are visible to the LLM, which then asks which to advertise.
  const mentionedProductIdEarly = mentionedProductsEarly.length === 1 ? mentionedProductsEarly[0] : null;
  const chosenProductIdHint = mentionedProductIdEarly || (mentionedProductsEarly.length === 0 ? priorProductChoice : null);

  let context;
  let intent;
  try {
    const [ctxResult, intentResult] = await Promise.all([
      loadStrategistContext({
        supabase, userId, conversationId, conversation,
        brandKit, businessProfile, mode: contextLoadMode, objective, pageContext,
        chosenProductIdHint,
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

    // Audience seed policy:
    //   - No audiences on file AND no saved default → seed cold_prospecting.
    //     The user has nothing to pick from; cold is the only viable path.
    //     customer_list becomes a SOFT recommendation ("upload a list") rather
    //     than a HARD gap that can't be answered.
    //   - Audiences ON FILE but no saved default → leave customer_list_choice
    //     null so the gap classifier surfaces customer_list as a HARD gap. The
    //     user picks their list or cold prospecting on the intake card. We do
    //     NOT silently commit to cold here — that would hide the fact that the
    //     user has a real list available and bias Blot toward never using it.
    //
    // History: we previously auto-filled from the first available audience,
    // which silently committed the campaign to that list for exclusion / LAL
    // without the user ever agreeing. Earlier fix swung to cold_prospecting
    // regardless; this revision splits the cases so the silent-commit rule
    // applies in both directions.
    if (workingDraft.user_inputs.customer_list_choice == null) {
      const availableAudiences = context.context_snapshot?.meta?.audiences || [];
      if (availableAudiences.length === 0) {
        workingDraft.user_inputs.customer_list_choice = "cold_prospecting";
        console.log("[strategist:seed] auto-filled customer_list_choice = cold_prospecting (no audiences on file)");
      } else {
        console.log(`[strategist:seed] skipped customer_list seed — ${availableAudiences.length} list(s) uploaded but no default saved; surfacing customer_list as HARD gap so user picks explicitly`);
      }
    }
  }
  // NOTE: context_snapshot is intentionally NOT stored on the draft. It's
  // loaded fresh every turn by `loadStrategistContext` and threaded as an
  // explicit param to resolvers / classifyGaps / derivePhase. Storing it on
  // the persisted draft caused drift bugs (AOV/margin gaps appearing after
  // tool calls because the persisted snapshot got stale or lost).

  // ── Resolve @ and # mentions ──────────────────────────────────────────
  // Frontend @-product / #-asset mentions arrive tagged with database IDs.
  // We use IDs directly instead of fuzzy-matching names.
  //   @product → auto-fill product_id_choice (only when exactly one mentioned,
  //              never override an existing pick)
  //   #asset   → surfaced in system prompt as [MENTIONED ASSETS] for creative reference
  const mentionedProductIds = Array.isArray(mentions?.products) ? mentions.products : [];
  const mentionedAssetIds = Array.isArray(mentions?.assets) ? mentions.assets : [];

  if (mentionedProductIds.length > 0 || mentionedAssetIds.length > 0) {
    console.log("[strategist:mention] received", {
      products: mentionedProductIds,
      assets: mentionedAssetIds,
      prior_choice: workingDraft.user_inputs.product_id_choice || null,
    });
  }
  if (mentionedProductIds.length === 1 && !workingDraft.user_inputs.product_id_choice) {
    workingDraft = {
      ...workingDraft,
      user_inputs: { ...workingDraft.user_inputs, product_id_choice: mentionedProductIds[0] },
      updated_at: new Date().toISOString(),
    };
    console.log("[strategist:mention] auto-filled product_id_choice =", mentionedProductIds[0]);
  } else if (mentionedProductIds.length > 1) {
    console.log("[strategist:mention] multiple products referenced — deferring pick to LLM:", mentionedProductIds);
  }
  if (mentionedAssetIds.length > 0) {
    console.log("[strategist:mention] assets referenced =", mentionedAssetIds);
  }

  // Persist any first-turn / mention-driven seeding.
  // Awaited because the end-of-turn metadata write (below) needs this row landed
  // before it re-reads fresh metadata, otherwise we race and lose the seeding.
  if (!context.working_draft || mentionedProductIds.length > 0) {
    try {
      await persistWorkingDraft(supabase, conversationId, userId, conversation?.metadata, workingDraft);
      console.log("[strategist:persist] seeded working_draft (first turn / mention)");
    } catch (e) {
      console.warn("[strategist:persist] seeding failed:", e.message);
    }
  }

  // ── Early gap classification + phase derivation ──────────────────────
  // Computed BEFORE the budget cascade so we can skip downstream work that
  // gather phase never uses. Both calls are pure, deterministic, and fast
  // (<5ms total) — no AI, no DB, no Meta. They read working_draft +
  // context_snapshot only.
  // `let` (not const) — gaps/phase may be re-derived after the budget cascade
  // promotes a chat-stated budget into a confirmed budget_intent (see the
  // adequacy promotion block ~50 lines below). When that promotion fires, the
  // budget + schedule HARD gaps close and the next gap becomes whatever was
  // queued behind them.
  let gaps = classifyGaps(workingDraft, context.context_snapshot);
  // Pass precomputed gaps so derivePhase doesn't re-run classifyGaps
  // internally (it would log a duplicate [strategist:gaps] line and
  // re-do work that's already in `gaps`).
  let phase = derivePhaseFn(workingDraft, context.context_snapshot, gaps);

  // Computed early so the cascade gate below can read it. Same definition
  // used downstream when building the prompt — single source of truth.
  const shouldEmitIntroSummary = !strategistCache.intro_summary_shown && intent === "plan_action";

  // ── Deterministic budget recommendation ───────────────────────────────
  // Computed only on plan-progress turns. NOW ASYNC: invokes AI Call A
  // (relevanceMatcher) and AI Call B (funnelEstimator) when needed. Both
  // are cached by hashed key so most turns hit cache. The LLM never decides
  // when to invoke these — the engine decides based on data availability
  // (calibrated → Call A → Call B → playbook fallback → null). Math itself
  // stays deterministic.
  //
  // Skipped on:
  //   - read-only turns (educational, off_topic) — no plan mutation
  //   - intro-summary turns — directive forbids surfacing the budget card
  //   - gather phase WHEN the next hard gap is NOT budget/schedule — the
  //     LLM is about to ask for product/audience/geo/pixel, and the budget
  //     projection has no consumer this turn.
  //
  // The cascade DOES run when the LLM is about to surface budget_schedule
  // (i.e. budget/schedule is the next gap) so the card's chat reasoning
  // has real deterministic numbers (recommended_daily_cents, projected_cpa,
  // break_even, target_cpa) instead of the LLM freelancing math from
  // get_industry_benchmarks (which historically hallucinated a "high end"
  // CPA that didn't reconcile with the cited point estimates).
  const skipBudgetCascade = shouldSkipBudgetCascade({
    isReadOnlyTurn, phase, gaps, shouldEmitIntroSummary, workingDraft,
  });
  if (skipBudgetCascade && phase === "gather") {
    console.log("[strategist:budget_rec] skipped", JSON.stringify({
      phase, intro_summary: shouldEmitIntroSummary,
      hard_gaps: gaps.hard.map((g) => g.field),
    }));
  }
  // The cascade runs AI Call A (relevanceMatcher) + AI Call B
  // (funnelEstimator), each 5-15s. Without an explicit status hint, the
  // ThinkingIndicator hangs on the prior step the whole time. Emit a
  // budget-specific phrase so the user sees movement.
  if (!skipBudgetCascade) {
    emitSSE({ type: "thinking", step: "Running the numbers on your product economics..." });
  }
  let budgetRec = skipBudgetCascade ? null : await computeBudgetRecommendation({
    workingDraft,
    contextSnapshot: context.context_snapshot,
    cache: conversation?.metadata?.strategist_cache || {},
    cacheUpdates: strategistCacheUpdates,
    supabase, userId,
  });
  // When the cascade is skipped (e.g., budget already collected on a prior
  // turn) BUT a prior turn persisted a recommendation, fall back to that.
  // decisionContext.feasibility needs the PURCHASE projection to compute
  // sustainable_ad_set_counts; without it, every event sits at count=0 and
  // primary_path returns no_viable_path. Hot-path bug from 2026-05-13 dogfood.
  if (!budgetRec && workingDraft?.blot_decisions?.budget_recommendation) {
    budgetRec = workingDraft.blot_decisions.budget_recommendation;
    console.log("[strategist:budget_rec] reused cached from working_draft");
  }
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

  // ── Adequacy promotion: honor a chat-stated budget without a card ────
  // When the user typed a daily budget earlier in chat (extract_budget_intent
  // wrote it to user_inputs.budget_extraction.stated_daily_cents) AND that
  // amount covers the deterministic recommendation comfortably (≥70% of
  // recommended_daily_cents), promote it directly to budget_intent with
  // confirmed_at stamped. The budget + schedule HARD gaps then close and
  // the next gap surfaces — no second confirmation card.
  //
  // Below the 70% bar (weak / close to break-even), we leave budget_extraction
  // speculative so the next turn still surfaces budget_schedule with the
  // recommendation explanation. The user gets to see the gap explicitly.
  //
  // Duration handling: if the user also stated a duration, use it; otherwise
  // fall back to the strategy's recommended_duration_days (typically 7d
  // learning-phase). Source field is stamped so we can distinguish chat-
  // promoted budgets from card-confirmed ones if we ever need to (refinements,
  // analytics, debugging).
  const ext = workingDraft?.user_inputs?.budget_extraction;
  const hasConfirmedBudget = workingDraft?.user_inputs?.budget_intent?.confirmed_at != null;
  if (
    !hasConfirmedBudget
    && budgetRec?.recommended_daily_cents != null
    && budgetRec.recommended_daily_cents > 0
    && ext?.stated_daily_cents != null
    && ext.stated_daily_cents > 0
  ) {
    const adequacy = ext.stated_daily_cents / budgetRec.recommended_daily_cents;
    if (adequacy >= 0.7) {
      const inferredDuration = ext.stated_duration_days ?? budgetStrategy?.recommended_duration_days ?? 7;
      const today = new Date().toISOString().slice(0, 10);
      workingDraft = {
        ...workingDraft,
        user_inputs: {
          ...(workingDraft.user_inputs || {}),
          budget_intent: {
            amount_cents: ext.stated_daily_cents,
            period: "daily",
            duration_days: inferredDuration,
            is_ongoing: false,
            start_date: today,
            confirmed_at: new Date().toISOString(),
            source: ext.stated_duration_days != null ? "from_chat" : "from_chat_inferred_duration",
            adequacy_ratio: Number(adequacy.toFixed(2)),
            stated_shape: budgetStrategy?.stated_shape ?? null,
          },
        },
      };
      // Persist immediately so the gap classifier's next call (postToolGaps,
      // synthetic-trigger paths, page reload) all see the same confirmed state.
      try {
        await persistWorkingDraft(supabase, conversationId, userId, conversation?.metadata, workingDraft);
      } catch (e) {
        console.warn("[strategist:budget_promote] persist failed:", e.message);
      }
      // Re-classify with the updated draft so downstream code (audience
      // refresh, prompt builder, intake card request gating) sees budget
      // and schedule as resolved this turn.
      gaps = classifyGaps(workingDraft, context.context_snapshot);
      phase = derivePhaseFn(workingDraft, context.context_snapshot, gaps);
      console.log("[strategist:budget_promoted_from_chat]", {
        adequacy: Number(adequacy.toFixed(2)),
        stated_daily: ext.stated_daily_cents,
        recommended: budgetRec.recommended_daily_cents,
        inferred_duration: inferredDuration,
        next_hard_gaps: gaps.hard.map((g) => g.field),
      });
    } else {
      console.log("[strategist:budget_inadequate_from_chat]", {
        adequacy: Number(adequacy.toFixed(2)),
        stated_daily: ext.stated_daily_cents,
        recommended: budgetRec.recommended_daily_cents,
      });
    }
  }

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
  // propose_plan_document tool + downstream consumers read the same source.
  //
  // When this block fires AND fused emit succeeds, preStreamPlanDocument
  // carries the emitted plan into the stream so the LLM tools registry
  // can drop propose_plan_document (preventing a duplicate emit attempt)
  // and the assistant message metadata can surface CampaignLinkCard.
  let preStreamPlanDocument = null;
  //
  // Skips when: hard gaps remain, plan already proposed (proposed_at set),
  // OR a proposed_plan already exists for this turn's draft (cached).
  //
  // ALSO skips when recommendations are pending acknowledgement — plan
  // generation is gated behind the user clicking Proceed on the
  // recommendations card so panel-driven fixes flow into the latest context
  // before Blot articulates the plan. If ack just landed this turn via the
  // acknowledge_recommendations tool, we run plan gen post-stream instead
  // (see the post-tool plan-gen block below).
  const planAlreadyProposed = workingDraft.user_inputs?.proposed_at != null;
  const draftHasNoPlan = !workingDraft.blot_decisions?.proposed_plan;
  const recsPendingAck = (() => {
    if (workingDraft.user_inputs?.recommendations_acknowledged_at) return false;
    const softCount = gaps.soft?.length || 0;
    const infoCount = gaps.info?.length || 0;
    return (softCount + infoCount) > 0;
  })();
  if (gaps.hard.length === 0 && !planAlreadyProposed && draftHasNoPlan && !recsPendingAck) {
    try {
      // Signal to the frontend that a plan is being built THIS turn so the
      // CampaignLinkCard renders a loading skeleton at the top of the bubble
      // from the start instead of appearing as a surprise after the stream.
      emitSSE({ type: "plan_pending" });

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

      // Fused emit (pre-stream path) — when the user just stepped into
      // plan_review for the first time AND has no warnings/recs pending,
      // bypass the review-card hop. The articulator wrote proposed_plan
      // above; emit the campaign_plans row now, stamp proposed_at, and
      // re-derive phase so the LLM stream knows the plan is already out.
      if (finalPlan) {
        const fused = await fusedEmitPlanDocument({
          supabase, userId, conversationId,
          brandKit, businessProfile,
          workingDraft,
          contextSnapshot: context.context_snapshot,
        });
        if (fused.planDocument) {
          preStreamPlanDocument = fused.planDocument;
          emitSSE({ type: "plan_document", data: preStreamPlanDocument });
          workingDraft = {
            ...workingDraft,
            user_inputs: {
              ...(workingDraft.user_inputs || {}),
              proposed_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          };
          // Re-derive phase + gaps after stamping proposed_at so the prompt
          // and tool registry below reflect the emit-complete state.
          gaps = classifyGaps(workingDraft, context.context_snapshot);
          phase = derivePhaseFn(workingDraft, context.context_snapshot, gaps);
          logEvent({
            level: "info", source: "strategist", eventType: "plan.emitted",
            message: "Strategist emitted plan via fused-emit (pre-stream)",
            context: {
              conversation_id: conversationId,
              plan_id: preStreamPlanDocument.plan_id,
              campaign_entity_id: preStreamPlanDocument.campaign_entity_id,
              path: "strategist_fused_pre_stream",
            },
            userId,
          }).catch(() => {});
        } else {
          console.warn("[strategist:fused-emit:pre-stream] failed:", fused.error);
        }
      }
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
    potential_sac_paths: sacState.potential_sac?.paths?.length || 0,
  }));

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
  // First-turn context summary flag was computed earlier (before the cascade
  // gate) so a single source of truth feeds both. See L362.

  const { staticPrefix, dynamicSuffix } = buildStrategistPromptParts({
    context, mode, intent, phase, gaps, userMessage: userContent,
    mentions: { products: mentions?.products || [], assets: mentionedAssetIds },
    shouldEmitIntroSummary,
    planAlreadyEmitted: !!preStreamPlanDocument,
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
    // Drop propose_plan_document / commit_propose from the registry when
    // we already fused-emitted pre-stream — prevents the LLM from making
    // a duplicate write that errors with "draft already exists".
    planAlreadyEmitted: !!preStreamPlanDocument,
  };
  const tools = buildToolsForPhase(toolCtx, { phase, intent });

  // ── Stream ────────────────────────────────────────────────────────────
  // Seed fullContent with the pre-LLM ack (if any) so the persisted
  // assistant message reads "ack + LLM body". Streamed chunks append below.
  let fullContent = ackText;
  // Seed planDocument from the pre-stream fused emit (if any) so the
  // assistant-message metadata builder below surfaces CampaignLinkCard
  // even when the LLM doesn't call propose_plan_document this turn.
  let planDocument = preStreamPlanDocument;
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

  // Intent + phase-aware thinking budget. Full 4000-token reasoning window
  // only when the strategist is actually making planning decisions — picking
  // budgets, weighing audiences, articulating a plan, reviewing warnings.
  //
  // 1024 is enough for:
  //   - read-only turns (educational / off_topic / plan_question) — concept Q&A
  //   - gather phase — only emits request_intake_card or ask_user to fill the
  //     next hard gap; no math, no plan articulation, no projection citing
  const lightThinking = isReadOnlyTurn || intent === "plan_question" || phase === "gather";
  const thinkingBudgetTokens = lightThinking ? 1024 : 4000;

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
        // Schema rejection: SDK marks tool-call invalid, skips execute, never
        // emits tool-result. Without this guard we silently lose the turn —
        // user sees the preamble and nothing else. Logs loud so the cause is
        // findable, and trips the fallback by leaving fullContent untouched.
        if (part.invalid) {
          const errMsg = part.error?.message || part.error?.toString() || JSON.stringify(part.error);
          console.error(`[strategist] INVALID tool-call: ${part.toolName} — ${errMsg}`);
          await logEvent({
            level: "error", source: "strategist", eventType: "tool.invalid_input",
            message: `Tool ${part.toolName} rejected by schema: ${errMsg}`,
            context: { tool_name: part.toolName, conversation_id: conversationId, error: errMsg },
            userId,
          }).catch(() => {});
          continue;
        }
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

      // ── Re-read working_draft + re-classify gaps BEFORE building the
      // fallback continuation directive. ─────────────────────────────────
      // update_* tools (update_product_choice, extract_budget_intent, etc.)
      // may have mutated the draft mid-stream and changed which gaps remain.
      // Without this re-read, the fallback directive references the
      // pre-stream `gaps` / `phase` variables, which can force it to surface
      // a card for a gap that was just resolved.
      //
      // Concrete repro that motivated this: user @-mentions a product whose
      // ID maps to a row missing product_type. LLM calls update_product_choice
      // to correct to the right row (which HAS product_type). Pre-stream gaps
      // said product_type was hard — fallback surfaced product_pricing card
      // even though the corrected product had everything. Post-tool gaps
      // showed [budget, schedule] only.
      let postToolDraftForFallback = workingDraft;
      try {
        const fresh = await readWorkingDraft(supabase, conversationId, userId);
        if (fresh) postToolDraftForFallback = fresh;
      } catch (e) {
        console.warn("[strategist] fallback draft re-read failed, using pre-stream state:", e.message);
      }
      // Merge in-memory blot_decisions (sac_state, budget_recommendation,
      // budget_strategy, etc.) — they live on workingDraft from this turn's
      // computation, not on the DB row. Same merge pattern the post-stream
      // path uses below at L1224ish.
      if (postToolDraftForFallback && workingDraft?.blot_decisions) {
        postToolDraftForFallback = {
          ...postToolDraftForFallback,
          blot_decisions: {
            ...(postToolDraftForFallback.blot_decisions || {}),
            ...workingDraft.blot_decisions,
          },
        };
      }
      const postToolGapsForFallback = classifyGaps(postToolDraftForFallback, context.context_snapshot);
      const postToolPhaseForFallback = derivePhaseFn(postToolDraftForFallback, context.context_snapshot, postToolGapsForFallback);

      // If gaps shifted post-tool and budget/schedule is now first AND either:
      //   (a) the pre-stream cascade was skipped (no budgetRec yet), OR
      //   (b) extract_budget_intent fired this turn (budget_extraction
      //       changed mid-stream → budget_strategy.case needs to re-classify
      //       e.g. 'default' → 'total_only' when user said "$5000 total",
      //       which produces aggressive + conservative options for the model
      //       to cite. Without this refresh, the model promises "two paths"
      //       while [Budget strategy] still shows the stale single-option
      //       'default' case.)
      // run cascade now so the fallback retry's chat_reasoning can cite real
      // deterministic numbers instead of freelancing math from
      // get_industry_benchmarks (the historic "$43.89 high end" hallucination
      // class of bug).
      const postToolFirstGap = postToolGapsForFallback.hard[0]?.field;
      const postToolBudgetIsNextGap = postToolFirstGap === "budget" || postToolFirstGap === "schedule";
      const extractBudgetIntentFired = lastToolCalls.some((t) => t.toolName === "extract_budget_intent");
      const needsCascadeRefresh = !budgetRec || extractBudgetIntentFired;
      if (needsCascadeRefresh && postToolBudgetIsNextGap && !isReadOnlyTurn && !shouldEmitIntroSummary) {
        try {
          const freshBudgetRec = await computeBudgetRecommendation({
            workingDraft: postToolDraftForFallback,
            contextSnapshot: context.context_snapshot,
            cache: conversation?.metadata?.strategist_cache || {},
            cacheUpdates: strategistCacheUpdates,
            supabase, userId,
          });
          if (freshBudgetRec) {
            const freshBudgetStrategy = computeBudgetStrategy({
              workingDraft: postToolDraftForFallback,
              contextSnapshot: context.context_snapshot,
              budgetRecommendation: freshBudgetRec,
              extracted: pickExtraction(postToolDraftForFallback),
            });
            postToolDraftForFallback = {
              ...postToolDraftForFallback,
              blot_decisions: {
                ...(postToolDraftForFallback.blot_decisions || {}),
                budget_recommendation: freshBudgetRec,
                ...(freshBudgetStrategy ? { budget_strategy: freshBudgetStrategy } : {}),
              },
            };
            console.log("[strategist:fallback-cascade] ran cascade — budget/schedule became first gap mid-turn");
          }
        } catch (e) {
          console.warn("[strategist:fallback-cascade] failed, continuing without fresh budgetRec:", e.message);
        }
      }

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
        // Phase-aware fallback uses POST-TOOL gaps + phase (re-read above).
        // plan_review with no hard_gaps is a special case: the model should
        // propose the plan, NOT invent a new card. In earlier dogfood the
        // LLM hit this state and hallucinated a sub_niche card on a
        // non-regulated industry (ski-wax / Fitness & Sports), so we close
        // the loophole here AND in the request_intake_card tool.
        const noGapsRemain = postToolGapsForFallback.hard.length === 0 && postToolGapsForFallback.soft.length === 0;
        const planReadyToPropose = postToolPhaseForFallback === "plan_review" && noGapsRemain;
        const warningsReviewPending = postToolPhaseForFallback === "warnings_review" && postToolGapsForFallback.hard.length === 0;
        const recommendationsReviewPending = postToolPhaseForFallback === "recommendations_review";
        // Detect "acknowledge_warnings just fired this turn" — the LLM
        // recognized the user's acceptance and persisted warnings_acknowledged_at
        // BUT then stalled without writing chat. The phase variable here is
        // STALE (computed at turn start, before the tool ran) — it still says
        // "warnings_review" even though the warnings are now acknowledged.
        // We can't re-derive phase mid-turn without re-reading working_draft
        // from the DB, so we special-case this state directly.
        const justAcknowledgedWarnings = lastToolCalls.some((t) => t.toolName === "acknowledge_warnings");
        // Same special-case for acknowledge_recommendations — phase variable
        // is stale (still "recommendations_review") but ack is persisted.
        // The post-tool plan-gen block downstream will fire; the fallback's
        // only job is to ensure non-empty chat for this turn.
        const justAcknowledgedRecommendations = lastToolCalls.some((t) => t.toolName === "acknowledge_recommendations");
        // STRATEGIST_PROMPT_THIN env gate — same flag as systemPrompt.js.
        // When true, swap the heavy continuation directives below for thin
        // variants: same state-safety guardrails (DO NOT call X), same
        // deterministic facts (heads-up notes), but no prescribed output
        // shapes, sentence counts, or section names. The else branch
        // (default / gather post-tool) is already thin and unchanged.
        const useThinPrompt = process.env.STRATEGIST_PROMPT_THIN === "true";
        let continuationDirective;
        if (alreadyHasCard) {
          continuationDirective = `[CONTINUATION — WRITE THE EXPLANATION TEXT NOW]\nYou surfaced a card but didn't write the accompanying explanation.\n\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nRequired: 2-4 sentences explaining what you found and what's needed. No more tool calls. Markdown allowed.`;
        } else if (justAcknowledgedRecommendations) {
          // The user said "let's see the plan" and the LLM correctly called
          // acknowledge_recommendations. The post-tool plan-gen block has
          // generated and fuse-emitted the plan; a campaign link card surfaces
          // below the chat as a link button only — no separate UI carries the
          // strategist's trade-off briefing. THIS RESPONSE is the founder's
          // entire briefing on what was built, what you weighed, what they
          // should watch, and what comes next. Build it with guardrails, not
          // templates — every plan is different and the response should feel
          // like it.
          const ackDecisionNotes = buildDecisionNotes({
            decisionContext: postToolDraftForFallback?.blot_decisions?.decision_context,
            computeBudgetRec: postToolDraftForFallback?.blot_decisions?.budget_recommendation,
            contextSnapshot: context.context_snapshot,
            workingDraft: postToolDraftForFallback,
          });
          const ackNotesBlock = ackDecisionNotes.length === 0
            ? `(No heads-up flags fired for this plan. Skip the "things to know" beat entirely. State the bet, set the success criteria, give next steps. Tight is fine.)`
            : ackDecisionNotes
                .map((n) => `  - [${n.severity.toUpperCase()}] ${n.title}\n    Detail: ${n.detail}`)
                .join("\n");
          // For self-verification: list every note key the LLM must surface.
          // This is rendered into the directive so the LLM sees an explicit
          // checklist and can verify coverage before submitting. Without this
          // the LLM tends to "select" notes that fit a smooth narrative and
          // silently drop the rest (especially INFO + CRITICAL — yes, both;
          // INFO because the LLM treats "brief" as "optional", CRITICAL
          // because the LLM tries to be conversational and folds them into
          // adjacent sections like the watch list).
          const ackNoteKeys = ackDecisionNotes.map((n) => n.key);
          const ackCriticalKeys = ackDecisionNotes
            .filter((n) => n.severity === "critical")
            .map((n) => n.key);
          if (useThinPrompt) {
            continuationDirective = [
              `[CONTINUATION — POST-PLAN BRIEFING, NO TOOL CALLS]`,
              `Tool results from your previous step:`,
              toolResultContext + preamble,
              ``,
              `The user said proceed. The plan is written and a campaign link card (a button link, no other UI) renders below your chat. Your response IS the founder's briefing.`,
              ``,
              `OPEN with ONE short sentence that picks up on what the user just said — in your own voice, not a structural marker. Examples of the SHAPE (don't copy the words): "Alright — pulled it together." / "Got it. Here's where this lands." / "Plan's ready, and there's a real call to make on it." Then transition naturally into the substance.`,
              ``,
              `DO NOT open with a bold heading like "**The Bet**" or any other section marker. The opener should sound like you're talking, not formatting.`,
              ``,
              `After the opener, brief them on the strategic bet, the trade-offs you weighed, the success criteria, and what's next. No prescribed structure or section order — find the shape that fits this plan.`,
              ``,
              `No tool calls this turn: request_intake_card, request_panel, propose_plan_document, commit_propose, and update_* tools are all off limits.`,
              ``,
              `HEADS-UP NOTES (deterministic — computed from this plan's decision context). The Detail field is authoritative; don't override with your Meta knowledge. Each note must appear in your response.`,
              `  CRITICAL = a trade-off the founder weighs BEFORE launching. Give it real space, name the gap with numbers, lay out the real options. Never compress into a watch-list bullet or a next-step.`,
              `  WARN = honest paragraph naming the trade-off and what it means for what they'll see.`,
              `  INFO = required mention but a tight one (one sentence is fine; quantify when the Detail quantifies).`,
              ackNotesBlock,
              ``,
              ackNoteKeys.length === 0
                ? `(No heads-up notes fired. After the opener, brief them on the bet, success criteria, and next steps. Tight is fine.)`
                : `Self-check: every key in [${ackNoteKeys.join(", ")}] appears as a discrete topic in your response.${ackCriticalKeys.length ? ` CRITICAL keys [${ackCriticalKeys.join(", ")}] each get a dedicated paragraph, not folded into watch list or next steps.` : ""}`,
            ].join("\n");
          } else {
          continuationDirective = [
            `[CONTINUATION — POST-PLAN STRATEGIST BRIEFING, NO TOOL CALLS]`,
            `Tool results from your previous step:`,
            toolResultContext + preamble,
            ``,
            `The user told you to proceed. The plan is written, persisted, and a campaign link card (a link button — no other UI) renders below your chat. YOUR RESPONSE IS THE FOUNDER'S ENTIRE BRIEFING — the only place they hear about the strategic bet, the trade-offs you weighed, the success criteria, and what to do next. Treat it that way.`,
            ``,
            `DO NOT call any further tool this turn:`,
            `  - DO NOT call request_intake_card / request_panel.`,
            `  - DO NOT call propose_plan_document.`,
            `  - DO NOT call commit_propose.`,
            `  - DO NOT call any update_* tool.`,
            ``,
            `STRATEGIST HEADS-UP NOTES (deterministic — computed from this plan's decision_context). EVERY note below MUST appear as a discrete, identifiable topic in your response. INFO severity does NOT mean optional — it means a tighter mention is fine, but skipping is not. Use the note's \`Detail\` field as the AUTHORITATIVE description of what's true: do not override it with your own knowledge of how Meta works. If the Detail says the list is exclusion-only, you write it as exclusion-only — do not write "seeded from your list" because you happen to know Advantage+ Audience can use seeds. Trust the Detail.`,
            `  CRITICAL = name the problem, quantify the gap, lay out the real options the founder has. Take a full dedicated paragraph. NEVER fold a CRITICAL note into the watch list or the next-steps list — it MUST appear as a standalone trade-off the founder weighs BEFORE launching. Converting a CRITICAL note into a kill-threshold ("watch for X") is the failure mode.`,
            `  WARN = honest dedicated paragraph naming the trade-off and what it means for what the founder will see.`,
            `  INFO = required mention. One sentence is fine. Quantify when the Detail quantifies (e.g. "30-50% CVR suppression" not "thinner intent").`,
            ackNotesBlock,
            ``,
            ackNoteKeys.length === 0
              ? `(No heads-up notes fired. Skip the trade-offs section entirely.)`
              : `SELF-VERIFICATION CHECKLIST (do this mentally before finishing your response): every key in this list appears as a discrete topic in your response, with the wording rooted in its Detail field — [${ackNoteKeys.join(", ")}]${ackCriticalKeys.length ? `. Critical keys [${ackCriticalKeys.join(", ")}] each get a dedicated paragraph in the trade-offs section, not in the watch list and not in next steps.` : "."} If any key is missing or fused into another section, add it before submitting.`,
            ``,
            `WHAT YOUR RESPONSE MUST DO (the substance — non-negotiable):`,
            `  1. Open warmly. A conversational opener that acknowledges the plan exists is allowed and encouraged — examples: "I've got your plan worked up for X", "Here's what I put together for X", "Plan's ready". What's forbidden is system-status copy ("Generating the campaign", "the card will appear below"). Drop into the strategic call right after.`,
            `  2. State the strategic call. What you're testing, what the bet rides on. Use working_draft.blot_decisions.proposed_plan.hypothesis_bet as raw material; rephrase in your voice. Never paste verbatim.`,
            `  3. Surface every heads-up note in a trade-offs section. Critical notes get their own dedicated paragraph with the gap quantified and real options laid out. Warn notes get an honest paragraph each. Info notes are tight one-liners. Order by severity (critical first) unless you have a clear reason to do otherwise.`,
            `  4. Set the success criteria. The deciding metric, the day, what triggers scale vs. kill. First-person ("I'm watching X by day Y"). CRITICAL notes do NOT belong here — this is operational guardrails AFTER the founder decides to launch.`,
            `  5. Close with concrete next steps + an iteration invite + a forward-look to creatives. The post-approval flow is: review the plan, adjust anything off, connect Meta and add a pixel if missing, then move to creative generation. Tell the founder this is the rhythm — "take a look, let me know what to adjust, once you're happy with the plan we'll move to creatives". Pick which next steps are actually relevant for THIS plan — don't list all of them mechanically. The creatives handoff is the forward-look that matters most because it tells the founder what's coming after they approve.`,
            ``,
            `HOW YOU DO IT (guardrails, not template — vary across runs):`,
            `  - Markdown is encouraged. Use **bold** for key numbers, the bet, section breaks where they serve clarity. Use short bullets or paragraphs as serves the moment — your call.`,
            `  - First-person strategist voice throughout. You are the senior media buyer who made the call. ("I'm betting on...", "I'm watching for...", "I'd weigh...".)`,
            `  - Length matches content. Many notes + a critical gap → longer briefing (~200-300 words across short sections). Clean plan with no notes → tight (~60-100 words). Don't pad, don't compress.`,
            `  - Vary your structure across runs. Two founders with two different plans should see two clearly different responses. No stock section headers. Find the right shape for THIS plan.`,
            ``,
            `HARD FORBIDS:`,
            `  - DO NOT skip ANY heads-up note — even INFO severity. The self-verification checklist above lists every key that must appear.`,
            `  - DO NOT convert a CRITICAL note into a watch threshold or a next-step. Critical means "founder should weigh this BEFORE launching" — it gets its own paragraph in the trade-offs section, not folded into operational guardrails downstream.`,
            `  - DO NOT override a note's Detail with your own knowledge of Meta. If the Detail says "exclusion-only", write it as exclusion-only. The Detail is the source of truth for what the system is actually doing.`,
            `  - DO NOT recite budget, duration, geo mechanics in a vacuum. Cite a number when it serves a trade-off; don't pad with mechanics that already live in the plan view.`,
            `  - DO NOT use system-status framing: no "Generating the campaign", no "the campaign card will appear below", no "I've created", no "I've set up", no "Here's what I built".`,
            `  - DO NOT minimize critical notes — words like "just one thing", "small heads up", "minor", "small concern" are forbidden when severity is CRITICAL. Name the problem at its real weight.`,
            `  - No em dashes in body copy. No semicolons. No "great question." No emoji.`,
          ].join("\n");
          }
        } else if (justAcknowledgedWarnings) {
          // The user accepted the warnings; warnings_acknowledged_at is now
          // persisted in working_draft. The phase will derive to plan_review
          // on the NEXT turn, where commit_propose becomes available. For
          // THIS turn, the registry still has warnings_review tools (no
          // commit_propose), so the LLM CANNOT transition to emit here —
          // the only safe action is plain chat text that primes the user
          // for the next step. Re-surfacing budget_schedule (the previous
          // failure mode) would loop the user back to a submitted card.
          continuationDirective = useThinPrompt
            ? `[CONTINUATION — ACKNOWLEDGE + STAGE NEXT, NO TOOL CALLS]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nThe user accepted the warning(s) and you called acknowledge_warnings. No more tools this turn — every HARD input is in, the plan isn't generated yet, and acknowledge_recommendations is locked until next turn (request_intake_card, propose_plan_document, commit_propose, update_* are all off limits).\n\nWrite a short natural reply in your voice that confirms the ack and frames what's coming next (a quick recommendations review, or the plan itself). Don't restate the warning the user already saw.`
            : `[CONTINUATION — ACKNOWLEDGE + STAGE THE NEXT STEP, NO TOOL CALLS]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nThe user just accepted the warning(s) and you correctly called acknowledge_warnings. DO NOT call any further tool this turn:\n  - DO NOT call request_intake_card (every HARD input is already captured — re-surfacing budget, audience, or product would loop the user back to a submitted card; this is the bug we are explicitly preventing).\n  - DO NOT call propose_plan_document (that's an emit-phase tool, not available now).\n  - DO NOT call commit_propose (the plan hasn't even been generated yet).\n  - DO NOT call acknowledge_recommendations (locked in warnings_review; only available next turn once phase derives to recommendations_review).\n  - DO NOT call any update_* tool.\n\nNEXT-PHASE CONTEXT: phase will derive to recommendations_review on the next turn IF the gap classifier still has SOFT or INFO items to surface (typical case). The recommendations card will surface on this turn; the user will see what to fix vs. note before plan generation, and can click Proceed to continue. If no recommendations are pending, phase derives directly to plan_review and the plan will generate.\n\nRequired: write 2-3 short sentences of plain markdown. Confirm the acknowledgement in your own voice (don't restate the warning the user already saw). Reference THIS user's specifics where natural. Frame what's next dynamically — a quick review of recommendations to fix or note (if recommendations payload is non-empty this turn), or the plan itself (if it's empty). Speak naturally for this user's situation; no literal templates. No bullet lists.`;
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
          continuationDirective = useThinPrompt
            ? `[CONTINUATION — PREAMBLE OR COMMIT]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is plan_review. No hard gaps, no pending warnings. Look at the user's most recent message:\n\n- If it's a card-submit confirmation receipt (capitalized structured phrases like "Set budget to $X/daily, N-day max review.", "Customer list locked in.", "Targeting <region>.", "Locked in pixel <id>.", "Set product economics: ..."), that's a SYSTEM RECEIPT, not user assent. Don't call any tool (no commit_propose, no extract_budget_intent, no update_*, no request_intake_card). Write a short natural review preamble framing the plan for this user and the two paths forward — refine by chat, or say commit / push / go.\n\n- If it's short and definitive ("yes", "commit", "push", "go", "looks good", "ship it"), call commit_propose. Don't call propose_plan_document directly. After the tool call, confirm the commit in 1-2 sentences.\n\n- Ambiguous (refinement like "change budget to $80") → default to the preamble path. The user can re-state or confirm next turn.`
            : `[CONTINUATION — DECIDE BETWEEN PREAMBLE OR COMMIT]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is plan_review. No hard gaps, no pending warnings. The review card will render automatically with the plan summary; your job is the chat that accompanies it.\n\nLook at the user's most recent message and pick ONE of two paths:\n\nPATH A — SYNTHETIC RECEIPT (most common when first entering plan_review):\nIf the message reads like an intake-submit confirmation receipt — examples: "Set budget to $X/daily, N-day max review[, starting YYYY-MM-DD].", "Customer list locked in.", "Cold prospecting confirmed — proceeding without past-buyer exclusion.", "Targeting <country>.", "Locked in pixel <id>.", "Set product economics: ...", "Locked in this product. Continue planning." — then this is a SYSTEM RECEIPT, not user assent. The corresponding field is already persisted with a fresh timestamp; the user has not yet said "go".\n  - DO NOT call commit_propose (the user has not explicitly assented).\n  - DO NOT call extract_budget_intent (the budget is locked via budget_intent.confirmed_at; re-extracting is a no-op that empties your turn).\n  - DO NOT call any update_* tool (no refinement was requested).\n  - DO NOT call request_intake_card (every HARD input is captured).\n  - Required: write 2-3 short sentences of plain markdown inviting review. Frame the plan for THIS user — pick 1-2 specifics that fit their case (delivery type, optimization event, budget shape, audience role) and reference them naturally. Name the two paths: refine any field by chatting (give an example phrasing matched to a field that's actually in this plan), or say commit / push / go. Speak in your own voice grounded in their plan; no literal template phrasing.\n\nPATH B — EXPLICIT ASSENT:\nIf the user's message is short and definitive — "yes", "commit", "push", "go", "ship it", "looks good", "ok let's run it", "send it" — then call commit_propose. That flips the plan to committed state; the next turn derives phase=emit and propose_plan_document fires there. DO NOT call propose_plan_document directly (wrong phase). After the tool call, write 2-3 sentences confirming the commit and naming what happens next (e.g. "Plan committed. Generating the brief now — it'll appear in the panel and as a campaign card.").\n\nIf the message is ambiguous (e.g. a refinement instruction like "change budget to $80"), default to PATH A — write the preamble. The user can then either re-state their refinement or confirm intent next turn. Calling commit_propose on a refinement would be a worse failure (skips the user's intended change).`;
        } else if (recommendationsReviewPending) {
          // Phase is recommendations_review. The recommendations card renders
          // automatically; the LLM's job is the strategist-voice framing with
          // **Before launch** / **Worth knowing** sections (or equivalent),
          // grounded in THIS user's economics + products.
          continuationDirective = useThinPrompt
            ? `[CONTINUATION — FRAME THE RECOMMENDATIONS, NO TOOL CALLS]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is recommendations_review. The card below already lists the soft + info items — don't re-list them. No tools this turn: request_intake_card, propose_plan_document, commit_propose, acknowledge_recommendations, update_* are all off limits (the user just submitted the last hard input and hasn't said proceed).\n\nFrame the highest-leverage items for THIS user in your voice — what each unlocks for their plan, grounded in their product / audience / economics. Close with the user's choice (address an item first, or move on). Speak about the choice itself, not UI elements.`
            : `[CONTINUATION — FRAME THE RECOMMENDATIONS, NO TOOL CALLS]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is recommendations_review. The recommendations card renders automatically below your chat with the soft + info items already populated; do NOT re-list them.\n\nDO NOT call any tool this turn. Specifically:\n  - DO NOT call request_intake_card (every HARD input is captured).\n  - DO NOT call propose_plan_document or commit_propose (no plan generated yet).\n  - DO NOT call acknowledge_recommendations (the user hasn't said proceed — they just submitted the last HARD input).\n  - DO NOT call any update_* tool.\n\nVOICE: senior media strategist briefing a founder. Talk about the USER's situation (their product, audience, economics) — not the system. No "the panel above", no "click Proceed", no "the plan generates without it". The card has its own affordances; you frame the strategy.\n\nOUTPUT SHAPE — plain markdown, two short sections:\n  Section 1 — bold heading like "**Before launch**" (or your variation). 1-3 sentences naming the 1-2 highest-leverage SOFT items framed by what each UNLOCKS for THIS user's plan. Skip the section if no SOFT items.\n  Section 2 — bold heading like "**Worth knowing**" (or your variation). 1-2 sentences on the INFO item that most materially shapes expectations for this user. Skip if no INFO is materially relevant.\n  One closing sentence giving the user the decision in their words (address an item first, or move on to the plan) — speak about the choice itself, not UI affordances.\n\nLENGTH: 3-6 sentences total. No bullet lists, no numbered steps, no code references. Headings are SHAPE references, not prescriptive openers — vary the wording to fit the situation.`;
        } else if (warningsReviewPending) {
          // All hard inputs filled; soft warning(s) pending acknowledgement.
          // The right surface is plain chat text — articulate the warning,
          // cite the math, and ask the user to refine or proceed. The user
          // accepting triggers acknowledge_warnings on a LATER turn; refining
          // triggers an update_* call. Surfacing another intake card here
          // produces the "loops back to budget" bug seen in dogfood.
          continuationDirective = useThinPrompt
            ? `[CONTINUATION — ARTICULATE THE WARNING IN CHAT, NO CARD]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is warnings_review. All HARD inputs filled, at least one soft warning is pending (see blot_decisions.soft_warnings). Don't call request_intake_card / propose_plan_document / ask_user — re-asking for a HARD input would loop the user back to a submitted card.\n\nWrite strategist chat: lead with the warning in plain English for THIS user, cite the math behind it, give them concrete ways forward, and ask which they want. No prescribed shape or length.`
            : `[CONTINUATION — ARTICULATE THE WARNING IN CHAT, NO CARD]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nPhase is warnings_review. All HARD inputs are filled. There is at least one SOFT warning pending the user's acknowledgement (see blot_decisions.soft_warnings).\n\nDO NOT call request_intake_card. DO NOT call propose_plan_document. DO NOT call ask_user. The budget, schedule, audience, and product are already captured — re-asking for any of them is the bug we are explicitly preventing here.\n\nRequired: write 3-6 sentences of consultant chat in plain markdown. Lead with the warning (e.g. "Heads up — projected $X vs $Y break-even"). Cite the math behind the number. Then offer 2-3 concrete ways to refine (raise AOV, change product, accept the risk) and ask the user which they want. No tool calls. The user's NEXT message will either accept (then a later turn calls acknowledge_warnings) or refine (then a later turn calls update_*).`;
        } else {
          // Inject FRESH post-tool hard gaps directly into the directive so
          // the LLM picks the right card. The [GAPS] block in the dynamic
          // prompt above was built pre-stream; if an update_* tool ran
          // mid-stream and resolved a gap, that block is stale.
          const freshHardGapList = postToolGapsForFallback.hard.map((g) => g.field);
          const freshGapsLine = freshHardGapList.length
            ? `[POST-TOOL HARD GAPS — supersedes the [GAPS] block above]: ${freshHardGapList.join(", ")}. Surface the FIRST one's card.`
            : `[POST-TOOL HARD GAPS — supersedes the [GAPS] block above]: (none remaining). If phase is plan_review, call propose_plan_document. Otherwise write a 1-2 sentence handoff with no tool call.`;
          continuationDirective = `[CONTINUATION — FINISH THE TURN NOW]\n${freshGapsLine}\n\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nData-fetch tools are no longer available, but SURFACING tools still are: request_intake_card (for next HARD gap), ask_user (rare), propose_plan_document (emit phase only).\n\nRequired: ONE surfacing tool call (matched to the FIRST post-tool gap above) PLUS 2-4 sentences of consultant-style chat (call → math → next step). If post-tool gaps are empty and phase is plan_review, call propose_plan_document instead — never fabricate a gap, and never surface a card for a gap that just resolved.`;
        }
        // Retry messages reuse the same cached static prefix; the continuation
        // directive appends to the dynamic suffix. This preserves the cache
        // hit on the prefix even on retry (saves 500-1500ms on the second
        // round-trip).
        //
        // Rebuild the dynamic suffix with the POST-TOOL draft so the
        // [GAPS], [Budget recommendation], [Budget strategy], and working_draft
        // blocks all reflect mid-turn mutations from update_* tools. Without
        // this, the LLM sees pre-stream state in those blocks and could
        // re-articulate a gap that just resolved (or miss budget numbers
        // the fallback cascade above just computed).
        const fallbackContext = { ...context, working_draft: postToolDraftForFallback };
        const { dynamicSuffix: freshDynamicSuffix } = buildStrategistPromptParts({
          context: fallbackContext,
          mode, intent,
          phase: postToolPhaseForFallback,
          gaps: postToolGapsForFallback,
          userMessage: userContent,
          mentions: { products: mentions?.products || [], assets: mentionedAssetIds },
          shouldEmitIntroSummary,
          planAlreadyEmitted: !!preStreamPlanDocument,
        });
        const retryDynamicSuffix = `${freshDynamicSuffix}\n\n${continuationDirective}`;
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

        const fallbackTools = buildFallbackToolsForPhase(toolCtx, { phase: postToolPhaseForFallback, intent });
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
            // See main-loop comment above. The fallback is the last line of
            // defense for surfacing a card — if the LLM's tool input fails
            // schema validation here, the user gets silence. Log loud and
            // let the deterministic profitability recovery (line ~1248) or
            // the empty-response handler catch the empty turn downstream.
            if (retryPart.invalid) {
              const errMsg = retryPart.error?.message || retryPart.error?.toString() || JSON.stringify(retryPart.error);
              console.error(`[strategist] INVALID tool-call (fallback): ${retryPart.toolName} — ${errMsg}`);
              await logEvent({
                level: "error", source: "strategist", eventType: "tool.invalid_input",
                message: `Fallback tool ${retryPart.toolName} rejected by schema: ${errMsg}`,
                context: { tool_name: retryPart.toolName, conversation_id: conversationId, error: errMsg, fallback: true },
                userId,
              }).catch(() => {});
              continue;
            }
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
    const acknowledgedThisTurn = lastToolCalls.some((t) => t.toolName === "acknowledge_warnings");
    if (stillEmpty && !acknowledgedThisTurn) {
      // Empty-response recovery used to compose a profitability lead via
      // composeProfitabilityResponse. That was removed: per-sale unit-economics
      // warnings no longer belong to the budget-asking turn, so synthesizing
      // one here would put us right back where we started. Fall through to
      // the standard error message; the user can re-state and we'll try again.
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
  // Uses the same gate as the pre-stream cascade (shouldSkipBudgetCascade)
  // so the skip rules are symmetric: skip on read-only / intro / gather
  // when budget isn't next gap; run when budget IS next gap (gather or not).
  // postToolGaps re-classified from finalDraft because mid-stream tools
  // (extract_budget_intent, update_*) may have shifted what counts as a gap.
  // Compute gaps first so we can pass them into derivePhase and skip its
  // internal hasHardGaps → classifyGaps call (which would log a duplicate
  // [strategist:gaps] line and re-do work).
  const postToolGaps = finalDraft
    ? classifyGaps(finalDraft, context.context_snapshot)
    : gaps;
  const postToolPhase = finalDraft
    ? derivePhaseFn(finalDraft, context.context_snapshot, postToolGaps)
    : phase;
  const skipPostToolCascade = shouldSkipBudgetCascade({
    isReadOnlyTurn,
    phase: postToolPhase,
    gaps: postToolGaps,
    shouldEmitIntroSummary,
    workingDraft: finalDraft,
  });
  if (finalDraft && !skipPostToolCascade) {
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

  // ── Post-tool plan generation (deferred from pre-stream) ───────────────
  // Pre-stream plan gen is gated on no-pending-recommendations so panel-driven
  // fixes feed the latest context. When the LLM calls acknowledge_recommendations
  // this turn the gate flips after the tool fires; we generate the plan here
  // AND fuse-emit it so the campaign card surfaces on the SAME turn (no
  // awkward "acknowledged → generating..." → next turn → see plan).
  const justAckedRecommendations = lastToolCalls.some((t) => t.toolName === "acknowledge_recommendations");
  const finalHardGapsClear = finalDraft && (postToolGaps?.hard?.length || 0) === 0;
  const finalDraftHasNoPlan = finalDraft && !finalDraft.blot_decisions?.proposed_plan;
  const finalDraftNotProposed = finalDraft && !finalDraft.user_inputs?.proposed_at;
  console.log("[strategist:post-ack:gate]", JSON.stringify({
    just_acked_recommendations: justAckedRecommendations,
    hard_gaps_clear: finalHardGapsClear,
    final_draft_has_no_plan: finalDraftHasNoPlan,
    final_draft_not_proposed: finalDraftNotProposed,
    tool_calls: lastToolCalls.map((t) => t.toolName),
  }));
  // Generate the plan only when it's missing. The fused emit step below
  // still runs whenever a plan exists but proposed_at is unset — that
  // covers the safety case where a prior turn (e.g. a stale build of the
  // synthetic-trigger, or an older conversation persisted before the
  // recs-pending gate landed) wrote proposed_plan into the draft without
  // ever emitting the campaign_plans row.
  if (justAckedRecommendations && finalHardGapsClear && finalDraftNotProposed) {
    try {
      // Signal to the frontend that a plan is being built so the loading
      // skeleton renders during the post-ack articulator + fused-emit window
      // instead of leaving the user staring at a dead cursor.
      emitSSE({ type: "plan_pending" });

      const decisionContext = computeDecisionContext({
        workingDraft: finalDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: finalDraft.blot_decisions?.budget_recommendation || budgetRec,
      });

      let finalPlan = finalDraft.blot_decisions?.proposed_plan || null;
      let finalSource = finalDraft.blot_decisions?.proposed_plan_meta?.source || null;
      let retryCount = 0;
      let sanityResult = null;

      if (finalDraftHasNoPlan) {
        let articulation = await proposePlanWithLLM({
          workingDraft: finalDraft,
          contextSnapshot: context.context_snapshot,
          decisionContext,
        });

        if (articulation.plan) {
          sanityResult = sanityCheck(articulation.plan, {
            decision_context: decisionContext,
            working_draft: finalDraft,
            context_snapshot: context.context_snapshot,
          });
          if (!sanityResult.ok) {
            retryCount = 1;
            const retryDraft = {
              ...finalDraft,
              user_inputs: {
                ...finalDraft.user_inputs,
                notes: [
                  ...(finalDraft.user_inputs?.notes || []),
                  `[SYSTEM RETRY] ${formatErrorsForLLMRetry(sanityResult.errors)}`,
                ],
              },
            };
            articulation = await proposePlanWithLLM({
              workingDraft: retryDraft,
              contextSnapshot: context.context_snapshot,
              decisionContext,
            });
            if (articulation.plan) {
              sanityResult = sanityCheck(articulation.plan, {
                decision_context: decisionContext,
                working_draft: finalDraft,
                context_snapshot: context.context_snapshot,
              });
            }
          }
        }

        finalPlan = articulation.plan;
        finalSource = articulation.source;
        if (!finalPlan || (sanityResult && !sanityResult.ok)) {
          const { buildMinimalSafePlan } = await import("./llmPlanGenerator/minimalSafeFallback");
          finalPlan = buildMinimalSafePlan({
            decisionContext,
            workingDraft: finalDraft,
            contextSnapshot: context.context_snapshot,
          });
          finalSource = finalPlan ? "minimal_safe_fallback" : "no_viable_path";
          if (finalPlan) {
            sanityResult = sanityCheck(finalPlan, {
              decision_context: decisionContext,
              working_draft: finalDraft,
              context_snapshot: context.context_snapshot,
            });
          }
        }

        finalDraft = {
          ...finalDraft,
          blot_decisions: {
            ...(finalDraft.blot_decisions || {}),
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
        console.log("[strategist:llm-plan:post-ack:persisted]", JSON.stringify({
          source: finalSource,
          retry_count: retryCount,
          sanity_ok: sanityResult?.ok ?? null,
        }));
      } else {
        console.log("[strategist:llm-plan:post-ack:reuse-existing]", JSON.stringify({
          source: finalSource,
        }));
      }

      // Fused emit — bypass the review-card hop. The articulator just wrote
      // proposed_plan; write the campaign_plans row directly, stamp
      // proposed_at so phase derives to emit on the next turn, and surface
      // CampaignLinkCard on THIS turn's assistant message.
      if (finalPlan) {
        console.log("[strategist:fused-emit:post-ack:start]");
        const fused = await fusedEmitPlanDocument({
          supabase, userId, conversationId,
          brandKit, businessProfile,
          workingDraft: finalDraft,
          contextSnapshot: context.context_snapshot,
        });
        console.log("[strategist:fused-emit:post-ack:result]", JSON.stringify({
          ok: !!fused.planDocument,
          plan_id: fused.planDocument?.plan_id || null,
          error: fused.error,
        }));
        if (fused.planDocument) {
          planDocument = fused.planDocument;
          emitSSE({ type: "plan_document", data: planDocument });
          finalDraft = {
            ...finalDraft,
            user_inputs: {
              ...(finalDraft.user_inputs || {}),
              proposed_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          };
          logEvent({
            level: "info", source: "strategist", eventType: "plan.emitted",
            message: "Strategist emitted plan via fused-emit (post-ack)",
            context: {
              conversation_id: conversationId,
              plan_id: planDocument.plan_id,
              campaign_entity_id: planDocument.campaign_entity_id,
              path: "strategist_fused_post_ack",
            },
            userId,
          }).catch(() => {});
        } else {
          console.error("[strategist:fused-emit:post-ack] FAILED:", fused.error);
        }
      }
    } catch (err) {
      console.error("[strategist:llm-plan:post-ack] threw, no plan this turn:", err.message, err.stack);
    }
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

  // Re-derive AFTER the post-tool soft-warnings recompute below — newly
  // surfaced warnings can flip plan_review → warnings_review. (postToolPhase
  // earlier only gates the budget cascade; it's pre-warnings.) Reuse
  // postToolGaps — hard gaps don't change during the soft-warnings recompute,
  // only the warnings array does.
  const finalPhase = finalDraft ? derivePhaseFn(finalDraft, context.context_snapshot, postToolGaps) : phase;

  // Recommendations card payload — surfaces SOFT + INFO gaps ONLY in the
  // recommendations_review phase. The card acts as a gate: user reviews
  // what to fix (via panels) or proceed; plan generation + fused emit run
  // only after Proceed. warnings_review keeps the recommendations card too
  // because the user is already in a "before-plan" review and SOFT/INFO
  // context belongs alongside the warning articulation.
  const showRecommendations = finalPhase === "recommendations_review" || finalPhase === "warnings_review";
  const recommendationsPayload = showRecommendations
    ? buildRecommendations({
        gaps: postToolGaps,
        budgetRec: finalDraft?.blot_decisions?.budget_recommendation || budgetRec,
        contextSnapshot: context.context_snapshot,
        decisionContext: finalDraft?.blot_decisions?.proposed_plan_meta?.decision_context || null,
      })
    : null;

  // Enrich intake card request with prefill from context_snapshot so the
  // wrapper component doesn't need a follow-up fetch. Card-type-specific:
  // brand_economics needs the chosen product + brand_kit AOV/margin defaults.
  //
  // DB fallback: when the chosen product is set but the snapshot's products
  // list misses (recent Shopify import, cohort filter, or a product-switch
  // race where the new product wasn't loaded yet), pre-fetch the row from
  // the products table and pass it as `hydratedProduct`. Without this the
  // intake card opens empty.
  let hydratedProductForCard = null;
  if (intakeCardRequest) {
    const draftForLookup = finalDraft || workingDraft;
    const productId =
      intakeCardRequest?.product_id ||
      draftForLookup?.user_inputs?.product_id_choice ||
      null;
    const inSnapshot = productId
      ? !!(context.context_snapshot?.business?.products || []).find(
          (p) => p.id === productId || p.shopify_product_id === productId,
        )
      : false;
    if (productId && !inSnapshot) {
      try {
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const fields =
          "id, shopify_product_id, title, price_cents, aov_cents, aov_source, aov_last_computed_at, margin_percent, product_type, product_url, status";
        const lookupRes = UUID_RE.test(productId)
          ? await supabase.from("products").select(fields)
              .eq("user_id", userId).eq("id", productId).maybeSingle()
          : await supabase.from("products").select(fields)
              .eq("user_id", userId).eq("shopify_product_id", productId).maybeSingle();
        const row = lookupRes?.data || null;
        if (row) {
          // Map to the loadProducts shape so enrichIntakeCardRequest sees
          // the same fields it expects from a snapshot product.
          hydratedProductForCard = {
            id: row.id,
            shopify_product_id: row.shopify_product_id,
            name: row.title,
            product_type: row.product_type,
            price_cents: row.price_cents,
            aov_cents: row.aov_cents ?? null,
            aov_source: row.aov_source ?? null,
            aov_last_computed_at: row.aov_last_computed_at ?? null,
            margin_pct: row.margin_percent,
            image_url: null,
            landing_page_url: row.product_url,
            status: row.status,
          };
          console.log("[strategist:enrich] hydrated product from DB fallback:", row.id);
        } else if (lookupRes?.error) {
          console.warn("[strategist:enrich] DB fallback lookup error:", lookupRes.error.message);
        }
      } catch (err) {
        console.warn("[strategist:enrich] DB fallback threw:", err.message);
      }
    }
  }
  const enrichedIntakeCard = intakeCardRequest
    ? enrichIntakeCardRequest(
        intakeCardRequest,
        context.context_snapshot,
        finalDraft || workingDraft,
        hydratedProductForCard,
      )
    : null;

  console.log("[strategist:turn:end]");
  console.dir({
    tools_called: lastToolCalls.map((t) => t.toolName),
    phase_after: finalPhase,
    plan_emitted: !!planDocument,
    panel_request: !!panelRequest,
    intake_card: enrichedIntakeCard?.card_type || null,
    ask_user: !!lastAskUser,
    response_chars: fullContent.length,
    tokens_total: tokens.total,
  }, { depth: null, colors: true });

  // Setup card payload — only on the intro-summary turn. The card renders
  // brand/region/pixel/audience as deterministic clickable rows above the
  // model's prose. The model is forbidden from restating these in text.
  const setupCardRows = shouldEmitIntroSummary
    ? buildIntroSetupCardPayload(context.context_snapshot, finalDraft || workingDraft)
    : null;

  // showBudgetCards still gates the funnel card (CPM/CTR/CVR ranges) below,
  // because that funnel build-up IS what we want users thinking about when
  // they pick a budget. The per-sale profitability card was removed from this
  // turn deliberately — when Blot is asking for budget, the chat should be
  // about budget + schedule + recommendation only, not unit economics. The
  // unit-economics warning still surfaces in warnings_review after the user
  // submits an unprofitable budget.
  const showBudgetCards = enrichedIntakeCard?.card_type === "budget_schedule";
  const profitabilityPnl = null;

  // Funnel card payload — surfaces only when AI Call B (funnelEstimator)
  // produced sourced CPM/CTR/CVR ranges. Visualizes the build-up from views
  // to cost per customer alongside the P&L.
  // Gated off in thin mode (STRATEGIST_PROMPT_THIN=true): the card was a
  // deterministic backstop from when we didn't trust the LLM to cite math
  // accurately. In thin mode the LLM is anchored to the [Budget
  // recommendation] block and explains funnel math conversationally — the
  // card just duplicates and competes with the chat for the user's attention.
  const funnelCardEnabled = process.env.STRATEGIST_PROMPT_THIN !== "true";
  const funnelPayload = (showBudgetCards && funnelCardEnabled) ? buildFunnelCardPayload(budgetRec) : null;

  const messageMetadata = {
    mode, path: "strategist", phase: finalPhase, intent,
    ...(planDocument && {
      plan_id: planDocument.plan_id, plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id, campaign_name: planDocument.campaign_name,
    }),
    ...(panelRequest && { panel_request: panelRequest }),
    ...(enrichedIntakeCard && { intake_card_request: enrichedIntakeCard }),
    ...(lastAskUser && { ask_user: lastAskUser }),
    ...(setupCardRows && setupCardRows.length && { setup_card: { rows: setupCardRows } }),
    ...(profitabilityPnl && { profitability_pnl: profitabilityPnl }),
    ...(funnelPayload && { funnel_card: funnelPayload }),
    ...(recommendationsPayload && { recommendations: recommendationsPayload }),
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

/**
 * Whether to skip the deterministic budget cascade for this turn.
 *
 * Originally the cascade ran every plan_action turn (expensive — 2 Sonnet
 * calls on cold). The first optimization skipped it for the entire gather
 * phase, but that starved the LLM of computed numbers when it surfaced the
 * budget_schedule card, and the LLM started freelancing math from
 * get_industry_benchmarks (hallucinating a "high end CPA" not in the data).
 *
 * Current rules: cascade runs when the LLM is about to surface budget_schedule
 * (first hard gap is budget/schedule, not intro turn) OR when the user named
 * a budget in chat (fresh budget_extraction) — even if budget isn't the next
 * gap. Blot consults on every stated budget as a strategist (verdict + why +
 * what would happen if they push through), so the cascade must produce real
 * numbers to back that consult. When the cascade can't project yet (product /
 * audience missing), it returns verdict=no_projection and the prompt tells
 * Blot to acknowledge honestly and defer the math.
 *
 * Cascade skips when:
 *   - read-only turn (educational, off_topic)
 *   - intro-summary turn (LLM forbidden from surfacing the card anyway)
 *   - gather phase AND the next gap isn't budget/schedule AND there is no
 *     fresh budget_extraction (no projection consumer)
 */
function shouldSkipBudgetCascade({ isReadOnlyTurn, phase, gaps, shouldEmitIntroSummary, workingDraft }) {
  if (isReadOnlyTurn) return true;
  if (phase !== "gather") return false;
  if (shouldEmitIntroSummary) return true;
  const firstHardGap = gaps?.hard?.[0]?.field;
  const budgetIsNextGap = firstHardGap === "budget" || firstHardGap === "schedule";
  if (budgetIsNextGap) return false;
  // Run the cascade when the user named a budget in chat that hasn't been
  // confirmed yet — Blot needs computed numbers to consult honestly.
  if (pickExtraction(workingDraft)) return false;
  return true;
}
