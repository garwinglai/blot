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
import { buildStrategistPrompt } from "./systemPrompt";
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
import { autoPickArchetype } from "./autoPickArchetype";
import { resolveSac, isSacActive } from "./sacResolver";
import { composePrefilledFromWorkingDraft } from "./composePrefilled";
import { incrementUsage } from "@/lib/utils/rateLimit";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { logEvent } from "@/lib/utils/eventLog";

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
  select_archetype: "Picking the right campaign shape",
  get_top_products: "Reading your catalog",
  get_past_winning_angles: "Pulling winning angles from past campaigns",
  get_review_themes: "Reading customer reviews",
  read_past_ad: "Reading the past ad",
  get_traffic_funnel: "Reading site traffic",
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

  // ── Strategist cache + delta-poll (must happen BEFORE context load) ──
  // We own a single `strategistCacheUpdates` bag for this turn. Every
  // strategist-internal write goes here and gets persisted at the end.
  // The bag is also passed to relevanceMatcher / funnelEstimator inside
  // computeBudgetRecommendation so AI calls cache through it.
  const strategistCache = conversation?.metadata?.strategist_cache || {};
  const strategistCacheUpdates = {};

  // Idle-gap detection: when the user has been away >30 min, the past Meta
  // data could have shifted (campaign launched in Meta UI, audience changed,
  // creative swapped). Run a cheap delta poll across all 3 levels; on any
  // structural change, invalidate the relevance cache + past_meta_ad_sets
  // loader cache so the next loadStrategistContext refetches.
  const lastUserMessageAt = strategistCache.last_user_message_at || null;
  const shouldPoll = shouldRunDeltaPoll({ lastUserMessageAt });
  console.log("\n[cpa-debug:delta-poll] gate check");
  console.dir({
    last_user_message_at: lastUserMessageAt,
    minutes_since: lastUserMessageAt ? Math.round((Date.now() - new Date(lastUserMessageAt).getTime()) / 60000) : null,
    threshold_min: 30,
    decision: shouldPoll ? "→ RUNNING delta poll" : "→ skipping (under threshold or first turn)",
  }, { depth: null, colors: true });
  if (shouldPoll) {
    try {
      const { data: integration } = await supabase
        .from("user_integrations")
        .select("access_token, ad_account_id")
        .eq("user_id", userId).eq("platform", "meta").eq("is_active", true)
        .not("ad_account_id", "is", null).maybeSingle();
      if (integration?.access_token && integration?.ad_account_id) {
        console.log("[cpa-debug:delta-poll] integration present, calling runDeltaPoll");
        const deltaResult = await runDeltaPoll({
          cacheUpdates: strategistCacheUpdates,
          bookmarks: strategistCache.meta_bookmarks || null,
          accessToken: integration.access_token,
          adAccountId: integration.ad_account_id,
        });
        console.log("[cpa-debug:delta-poll] runDeltaPoll result");
        console.dir(deltaResult, { depth: null, colors: true });
        // When changes detected, invalidate the cache that
        // loadStrategistContext is about to read. Mutating
        // `conversation.metadata.strategist_cache` is request-scoped and
        // safe — propagates the invalidation into loadStrategistContext's
        // `cache = conversation?.metadata?.strategist_cache` snapshot.
        if (deltaResult.changed) {
          if (!conversation.metadata) conversation.metadata = {};
          if (!conversation.metadata.strategist_cache) conversation.metadata.strategist_cache = {};
          conversation.metadata.strategist_cache.meta_relevance = null;
          conversation.metadata.strategist_cache.past_meta_ad_sets = null;
          console.log("[cpa-debug:delta-poll] CHANGES DETECTED — invalidated meta_relevance + past_meta_ad_sets",
            deltaResult.changed_counts);
        }
      } else {
        console.log("[cpa-debug:delta-poll] no Meta integration, skipping");
      }
    } catch (err) {
      console.warn("[cpa-debug:delta-poll] threw, continuing with stale cache:", err.message);
    }
  }

  // ── Load context ──────────────────────────────────────────────────────
  let context;
  try {
    context = await loadStrategistContext({
      supabase, userId, conversationId, conversation,
      brandKit, businessProfile, mode, objective, pageContext,
    });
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
      workingDraft.user_inputs.customer_list_choice = defaults.audience.customer_list_id;
      console.log("[strategist:seed] auto-filled customer_list_choice from campaign_defaults");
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
  // Computed every turn. NOW ASYNC: invokes AI Call A (relevanceMatcher) and
  // AI Call B (funnelEstimator) when needed. Both are cached by hashed key
  // so most turns hit cache. The LLM never decides when to invoke these —
  // the engine decides based on data availability (calibrated → Call A →
  // Call B → playbook fallback → null). Math itself stays deterministic.
  const budgetRec = await computeBudgetRecommendation({
    workingDraft,
    contextSnapshot: context.context_snapshot,
    cache: conversation?.metadata?.strategist_cache || {},
    cacheUpdates: strategistCacheUpdates,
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
        archetype: workingDraft.blot_decisions?.archetype || null,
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

  // ── Per-turn classification ───────────────────────────────────────────
  // contextSnapshot threaded explicitly so resolvers don't depend on
  // potentially-stale draft.context_snapshot.
  const [{ intent }, gaps] = await Promise.all([
    classifyStrategistIntent({ content: userContent, recentMessages: history.slice(-3) }),
    Promise.resolve(classifyGaps(workingDraft, context.context_snapshot)),
  ]);

  // ── Audience matching refresh (gather → plan transition only) ─────────
  // When all hard gaps clear AND the user picked a real audience id (not the
  // cold_prospecting sentinel), check whether the audience is still in
  // matching state with Meta. If so, hit Meta once for fresh count, update
  // the customer_lists row, and stamp working_draft so the strategist can
  // surface the situation to the user.
  //
  // Only runs ONCE at this transition (when archetype hasn't been picked yet)
  // to avoid hitting Meta on every chat turn after that.
  if (gaps.hard.length === 0 && !workingDraft.blot_decisions?.archetype) {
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
        // Update the in-memory context too so audience usage block re-derives correctly.
        const audiences = context.context_snapshot?.meta?.audiences || [];
        const idx = audiences.findIndex((a) => a.id === audienceChoice);
        if (idx >= 0 && refreshed.match_count != null) {
          audiences[idx] = { ...audiences[idx], meta_match_count: refreshed.match_count };
        }
      } catch (err) {
        console.warn("[strategist:audience-refresh] failed:", err.message);
      }
    }
  }

  // ── Deterministic archetype + target_cpa pick ─────────────────────────
  // Runs the moment HARD gaps clear AND archetype isn't already picked.
  // Replaces the prior "LLM must remember to call select_archetype" pattern,
  // which kept getting stuck on phase=gather/no_archetype because the LLM
  // forgot the call. The LLM's job is now articulation, not decision.
  if (gaps.hard.length === 0 && !workingDraft.blot_decisions?.archetype) {
    const archetypePatch = autoPickArchetype({
      workingDraft, contextSnapshot: context.context_snapshot,
    });
    if (archetypePatch) {
      workingDraft = {
        ...workingDraft,
        blot_decisions: { ...(workingDraft.blot_decisions || {}), ...archetypePatch },
        updated_at: new Date().toISOString(),
      };
      console.log("[strategist:archetype:auto-picked]", archetypePatch.archetype, "target_cpa=", archetypePatch.target_cpa_cents);
    }
  }

  // ── SAC (Special Ad Category) resolution ──────────────────────────────
  // Computed every turn — both because the user's industry can change and
  // because sub_niche_choice can change between turns. Stashed on
  // blot_decisions so the LLM (via system prompt) and downstream consumers
  // (review card, archetype selector, audience strategy) can read it.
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
    has_archetype: !!workingDraft.blot_decisions?.archetype,
    has_target_cpa: !!workingDraft.blot_decisions?.target_cpa_cents,
    soft_warnings: workingDraft.blot_decisions?.soft_warnings?.length || 0,
  }, { depth: null, colors: true });

  emitSSE({ type: "strategist_state", phase, intent, gap_count: gaps.all.length });

  // ── Build prompt + tools ──────────────────────────────────────────────
  const system = buildStrategistPrompt({
    context, mode, intent, phase, gaps, userMessage: userContent,
    mentions: { products: mentions?.products || [], assets: mentionedAssetIds, integrations: mentionedIntegrations },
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

  const validHistory = (history || []).filter((m) => m.content && m.content.trim());
  const recent = validHistory.slice(-30);
  const messages = [
    ...recent.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userContent },
  ];

  try {
    const { result } = streamTextWithFallback("chat", {
      system, messages, tools,
      maxSteps: 8, maxTokens: 16000,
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
    const needsFallback = hasUsefulEndState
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
        let continuationDirective;
        if (alreadyHasCard) {
          continuationDirective = `[CONTINUATION — WRITE THE EXPLANATION TEXT NOW]\nYou surfaced a card but didn't write the accompanying explanation.\n\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nRequired: 2-4 sentences explaining what you found and what's needed. No more tool calls. Markdown allowed.`;
        } else if (planReadyToPropose) {
          continuationDirective = `[CONTINUATION — PROPOSE THE PLAN NOW]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nThere are NO hard gaps and NO soft warnings remaining. Phase is plan_review. Your job is to call propose_plan_document — that is the only correct surfacing tool here.\n\nDO NOT call request_intake_card. There is no missing field to ask about. Inventing a sub_niche, geo, or pixel card here would be wrong — those gaps would be in [GAPS] if they applied.\n\nRequired: call propose_plan_document with the working_draft snapshot, then write 2-4 sentences of consultant chat (call → math → next step).`;
        } else {
          continuationDirective = `[CONTINUATION — FINISH THE TURN NOW]\nTool results from your previous step:\n${toolResultContext}${preamble}\n\nData-fetch tools are no longer available, but SURFACING tools still are: request_intake_card (for next HARD gap), ask_user (rare), propose_plan_document (emit phase only).\n\nRequired: ONE surfacing tool call (matched to the next [GAP] above) PLUS 2-4 sentences of consultant-style chat (call → math → next step). If [GAPS] is empty and phase is plan_review, call propose_plan_document instead — never fabricate a gap.`;
        }
        const retrySystem = `${system}\n\n${continuationDirective}`;

        const fallbackTools = buildFallbackToolsForPhase(toolCtx, { phase, intent });
        const { result: retryResult } = streamTextWithFallback("chat", {
          system: retrySystem, messages, tools: fallbackTools,
          // 3 steps so the LLM can recover from a single tool rejection
          // (e.g. budget_schedule rejected because profitable=false → retry
          // with ask_user). Was 2 → fallback ran out of steps after rejection.
          maxSteps: 3, maxTokens: 8000,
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
    if (stillEmpty) {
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
        console.error("[strategist] empty response after fallback");
        const fallbackMsg = "I hit a snag finishing that response. Tell me one more time what you want to run a campaign for, and I'll start fresh.";
        fullContent = fallbackMsg;
        emitSSE({ type: "chunk", content: fallbackMsg });
        await logEvent({
          level: "warn", source: "strategist", eventType: "run.empty_response",
          message: "Strategist returned no content after fallback",
          context: { conversation_id: conversationId, tool_calls: lastToolCalls.map(t => t.toolName) },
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
    fullContent = "I ran into an issue. Want me to try again?";
    emitSSE({ type: "chunk", content: fullContent });
  }

  fullContent = stripXmlFromContent(fullContent);
  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

  // Re-read draft after the turn (update_* tools may have advanced state).
  let finalDraft = await readWorkingDraft(supabase, conversationId, userId);

  // Recompute budget_recommendation + budget_strategy from POST-tool state.
  // Required because extract_budget_intent writes signals during the LLM
  // step; the strategy computed in steps ④-⑤ above predates those writes.
  // Without this re-pass, the merged card surfaces with "default" case
  // even when the user just stated a daily / total / deadline this turn.
  if (finalDraft) {
    // Same async invocation as the main pass — cache + cacheUpdates threaded
    // so post-tool recompute also benefits from cache + persists writes.
    const freshBudgetRec = await computeBudgetRecommendation({
      workingDraft: finalDraft,
      contextSnapshot: context.context_snapshot,
      cache: conversation?.metadata?.strategist_cache || {},
      cacheUpdates: strategistCacheUpdates,
    });
    let freshBudgetStrategy = null;
    if (freshBudgetRec) {
      freshBudgetStrategy = computeBudgetStrategy({
        workingDraft: finalDraft,
        contextSnapshot: context.context_snapshot,
        budgetRecommendation: freshBudgetRec,
        archetype: finalDraft.blot_decisions?.archetype || null,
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

  // Persist finalDraft when warnings or recomputed budget_strategy changed.
  // Re-read metadata fresh so we don't clobber strategist_cache / other
  // fields written by a concurrent intake-submit during this turn.
  if (warningsChanged && finalDraft) {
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
  strategistCacheUpdates.last_user_message_at = new Date().toISOString();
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

async function persistWorkingDraft(supabase, conversationId, userId, baseMeta, draft) {
  const meta = { ...(baseMeta || {}), working_draft: draft };
  const { error } = await supabase
    .from("conversations")
    .update({ metadata: meta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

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
function composeProfitabilityResponse({ rec, product, products }) {
  const $ = (c) => c == null ? "?" : `$${(c / 100).toFixed(0)}`;
  const projected = rec.projected_cpa_cents;
  const breakEven = rec.break_even_cpa_cents;
  const aov = rec.aov_cents;
  const margin = rec.margin_pct;
  const lossCents = projected - breakEven;
  const productName = product?.name || "This product";

  // Computed targets — the AOV that closes the gap (projected ÷ margin %),
  // and the margin that closes it (projected ÷ AOV × 100).
  const targetAovCents = margin > 0 ? Math.round((projected * 100) / margin) : null;
  const targetMarginPct = aov > 0 ? Math.round((projected / aov) * 100) : null;

  // Find product alternatives from THIS user's catalog with stronger
  // economics. Prefer products with margin > current margin OR aov > current
  // aov. Skip the chosen product, gift cards, archived/hidden SKUs.
  const alternatives = (products || [])
    .filter((p) => {
      if (!p || p.id === product?.id) return false;
      const name = (p.name || "").toLowerCase();
      if (name.includes("gift card") || name.includes("archived") || name.includes("hidden") || name.includes("draft")) return false;
      const pAov = p.aov_cents || p.price_cents || 0;
      const pMargin = p.margin_pct || 0;
      return (pMargin > margin) || (pAov > aov);
    })
    .sort((a, b) => {
      const aScore = (a.margin_pct || 0) * 1000 + (a.aov_cents || a.price_cents || 0);
      const bScore = (b.margin_pct || 0) * 1000 + (b.aov_cents || b.price_cents || 0);
      return bScore - aScore;
    })
    .slice(0, 2);

  // Bundle suggestion — pick a product different from chosen one to bundle
  // with. Prefer accessory-type SKUs (wax, gift cards excluded). For sports,
  // 'wax' is a natural accessory; otherwise just pick the next sibling.
  const bundleCandidate = (products || []).find((p) => {
    if (!p || p.id === product?.id) return false;
    const name = (p.name || "").toLowerCase();
    if (name.includes("gift card") || name.includes("archived") || name.includes("hidden")) return false;
    return name.includes("wax") || name.includes("accessory") || name.includes("kit");
  }) || alternatives[0] || null;

  const bundleHint = bundleCandidate
    ? `bundle this with ${bundleCandidate.name}`
    : "bundle with a complementary accessory or 2-pack discount";

  const altNames = alternatives.length
    ? alternatives.map((p) => p.name).join(" or ")
    : "other SKUs in your catalog that may have stronger unit economics";

  const lines = [];
  lines.push(`**Heads up before we size this** — projected **${$ (projected)} per customer** vs your **${$ (breakEven)} break-even**, so we'd lose roughly **${$ (lossCents)} per sale** at these rates (${$ (aov)} average order at ${margin}% margin).`);
  lines.push("");
  lines.push("Three things worth knowing before you commit:");
  lines.push("");
  lines.push(`- **Raise the average order to ${targetAovCents ? $(targetAovCents) + "+" : "close the gap"}** — ${bundleHint}; offer a checkout upsell; introduce a tune-up or service add-on.`);
  lines.push(`- **Raise the margin to ~${targetMarginPct ?? "?"}%** — renegotiate supplier costs; consider drop-shipping a higher-margin variant; check if there's a private-label option.`);
  lines.push(`- **Pick a different product** — your catalog has ${altNames}, which may pencil out better.`);
  lines.push("");
  lines.push("Want to push through and size the budget anyway, or fix one of these first?");

  return lines.join("\n");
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

/**
 * Resolve prefill data per card_type so the wrapper renders without
 * follow-up fetches. Card-type-specific:
 *   - product_pick: full product list (handled inside the card via SWR)
 *   - product_pricing: chosen product + brand_kit fallback
 *   - budget_schedule: chosen product + recommended_daily_cents (from
 *     blot_decisions.target_cpa_cents × 50 events) + objective + industry
 *   - meta_pixel: current pixel_id_choice if any
 *   - geo: current geo_intent if any
 *   - customer_list: current customer_list_choice + audiences list
 *   - sub_niche: industry label + current sub_niche_choice
 *
 * Falls back gracefully when product_id resolves to nothing (LLM
 * hallucinated id, product deleted, etc.).
 */
function enrichIntakeCardRequest(req, contextSnapshot, workingDraft) {
  if (!req) return null;
  const cs = contextSnapshot || {};
  const ui = workingDraft?.user_inputs || {};
  const decisions = workingDraft?.blot_decisions || {};
  const productId = req.product_id || ui.product_id_choice || null;
  const product = productId
    ? cs.business?.products?.find((p) => p.id === productId || p.shopify_product_id === productId) || null
    : null;

  const productPrefill = product ? {
    id: product.id,
    shopify_product_id: product.shopify_product_id,
    name: product.name,
    image_url: product.image_url || null,
    price_cents: product.price_cents ?? null,
    aov_cents: product.aov_cents ?? null,
    aov_source: product.aov_source ?? null,           // 'shopify_basket' | 'user_manual' | null
    aov_last_computed_at: product.aov_last_computed_at ?? null,
    margin_pct: product.margin_pct ?? null,
    product_type: product.product_type ?? null,
    // landing_page_url is loadProducts' field name for the products.product_url
    // column (renamed there to avoid confusion with the page_context.product_url).
    product_url: product.landing_page_url ?? null,
  } : null;

  // brandKit prefill is intentionally null for AOV/margin defaults — those
  // fields used to fall back to account-level business AOV/margin, which
  // produced misleading prefills when product economics differed from the
  // catalog average. Path C reads exclusively from the chosen product (or a
  // user override). Pricing card components no longer consume aov_cents_default
  // or margin_pct_default — leaving the prefill object null is the correct shape.
  const brandKitPrefill = null;

  // Card-type-specific extras
  let extras = {};
  if (req.card_type === "budget" || req.card_type === "schedule" || req.card_type === "budget_schedule") {
    // Single source of truth: blot_decisions.budget_recommendation +
    // budget_strategy, both computed deterministically every turn. Card +
    // LLM chat both read these so the math + words match.
    // `budget` and `schedule` are legacy aliases; ChatMessage routes them
    // all to StrategistBudgetScheduleCard.
    extras = {
      objective: ui.objective_choice || "OUTCOME_SALES",
      industry: cs.business?.industry || null,
      recommendation: decisions.budget_recommendation || null,
      strategy: decisions.budget_strategy || null,
      budget_intent: ui.budget_intent || null,
    };
  } else if (req.card_type === "geo") {
    extras = { geo: ui.geo_intent || null };
  } else if (req.card_type === "customer_list") {
    extras = {
      customer_list: ui.customer_list_choice ? { id: ui.customer_list_choice } : null,
      geo: ui.geo_intent || null,
      audiences: cs.meta?.audiences || [],
    };
  } else if (req.card_type === "meta_pixel") {
    extras = { pixel: ui.pixel_id_choice ? { id: ui.pixel_id_choice } : null };
  } else if (req.card_type === "sub_niche") {
    // Surface SAC restrictions on the card so the user sees what they're
    // agreeing to BEFORE picking. The base SAC (e.g. HOUSING for Real Estate)
    // applies regardless of sub_niche; the sub_niche refines which extra
    // categories layer on top (e.g. mortgage_financing adds CREDIT).
    const sacState = decisions.sac_state || null;
    extras = {
      industry_label: cs.business?.industry || null,
      sub_niche: ui.sub_niche_choice ? { id: ui.sub_niche_choice } : null,
      sac_state: sacState ? {
        regime: sacState.regime,
        categories: sacState.categories,
        restrictions: sacState.restrictions || [],
        openers: sacState.openers || [],
      } : null,
    };
  }

  return {
    ...req,
    product_id: product?.id || productId || null,
    prefill: { product: productPrefill, brand_kit: brandKitPrefill, ...extras },
  };
}

/**
 * Slim review_card_data — embedded in assistant message metadata when phase
 * lands in plan_review so ChatMessage can render the review card without a
 * follow-up fetch. Keep payload tight: just the bits the card actually
 * displays (one product, brand_kit defaults, audience names, draft itself).
 */
function buildReviewCardData(workingDraft, contextSnapshot) {
  if (!workingDraft) return null;
  const ui = workingDraft.user_inputs || {};
  const cs = contextSnapshot || {};
  const product = cs.business?.products?.find((p) => p.id === ui.product_id_choice);
  return {
    working_draft: workingDraft,
    context_snapshot: {
      business: cs.business ? {
        name: cs.business.name,
        industry: cs.business.industry,
        // aov_cents / margin_pct deliberately omitted — Path C uses
        // per-product economics (the product is included below). Surfacing
        // account-level numbers here led the review card to label AOV as
        // "from your business economics" when it should read from the
        // chosen product's price/aov.
        products: product ? [product] : [],
      } : null,
      meta: cs.meta ? {
        pixel_id: cs.meta.pixel_id ?? null,
        audiences: (cs.meta.audiences || []).slice(0, 5).map((a) => ({ id: a.id, name: a.name })),
      } : null,
    },
  };
}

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
