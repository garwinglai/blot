/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getCredits } from "@/lib/billing/credits";
import { TOPUP_PER_CREDIT_USD } from "@/lib/billing/creditConfig";
import { generateTitle } from "@/lib/ai";
import { fetchUserData, formatBrandKitAsContext } from "@/services/data-context";
import { assembleCampaignContext } from "@/services/analysis/buildCampaignContext";
import { assembleProductContext } from "@/services/analysis/assembleProductContext";
import { buildBrandKit } from "@/lib/brand";
import {
  buildBusinessProfile,
  requiresNicheConfirmation,
} from "@/lib/ads/business/BusinessProfile";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { fetchWebSearchResults } from "@/lib/ai/shared/webSearch";
import { runStreamController } from "./streamHandler";
import { runBlot } from "@/lib/ai/agents/blot/runBlot";
import { isSimpleChatEnabled } from "@/lib/ai/agents/blot/simple/flag";
import { runPlanStartTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/planStart";
import { runNewCampaignChoiceTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/newCampaignChoice";
import { persistAssetMentions } from "@/lib/ai/agents/blot/stateHelpers/persistAssetMentions";
import { loadCreativePhaseContext } from "@/lib/ai/agents/blot/contextBlocks/loadCreativePhase";
import { classifyMode } from "@/lib/ai/classification/classifyMode";
import { buildCampaignAnalystRoute } from "@/lib/ai/agents/analyst/routeHandler";
import { buildMultiActionDirective } from "@/lib/ai/shared/multiActionDetector";
import { buildPlanContextBlock } from "./buildPlanContextBlock";
import { getKnowledgeBlockForTopic } from "@/lib/ads/business/knowledgeBlocks";
import { MODES } from "@/lib/ai/classification/modeConstants";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * When a notification is proactive-tool-backed (type = "recommend_<action>:<entity_type>:<entity_id>"),
 * inject a directive so the AI calls the matching tool immediately rather than
 * just paraphrasing the notification and waiting for user input.
 */
function buildNotificationToolDirective(notifType) {
  if (!notifType || typeof notifType !== "string") return "";
  const match = notifType.match(/^recommend_(\w+):(\w+):(.+)$/);
  if (!match) return "";
  const [, action, entity_type, entity_id] = match;
  const toolMap = {
    revert: "recommend_revert_scale",
    scale: "scale_budget",
    pause: "pause_entity",
  };
  const toolName = toolMap[action];
  if (!toolName) return "";
  return `\n\nACTION REQUIRED: Call ${toolName} IMMEDIATELY with entity_type="${entity_type}" and entity_id="${entity_id}". The user clicked the notification to review this exact recommendation — surface the approval card first, then let them decide. Do NOT ask "what would you like to do" or paraphrase — call the tool first.`;
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let {
      conversationId,
      content,
      mentions,
      model,
      aspectRatio,
      layoutId,
      imageUrls = [],
      productImages: productImagesFromRequest = [],
      // User-selected reel video model id ("seedance" | "kling3" | "veo3").
      videoModel = null,
      // User-selected image-gen model id ("nanobanana" | "seedream4" | "fluxkontext").
      imageModel = null,
      extraMetadata,
      pageContext,
      // Synthetic-trigger signal — set by StrategistCardShell after a
      // successful intake-submit. Routes this turn to runSyntheticTrigger
      // (deterministic, no conversational LLM) instead of runStrategist.
      // See src/lib/ai/agents/strategist/syntheticTrigger/.
      source,
      card_type,
      // Hard-pin this conversation to a campaign (set by the Report tab's
      // "Chat with Blot"). Persists campaign grounding beyond the open panel.
      pin_campaign_id,
    } = await request.json();
    if (!conversationId || !content) {
      return new Response(JSON.stringify({ error: "conversationId and content are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parallelize credit check + conversation + history fetches (saves ~200-300ms)
    const [credits, { data: conversation, error: convError }, { data: history }] =
      await Promise.all([
        getCredits(user.id, supabase),
        supabase
          .from("conversations")
          .select("id, title, total_tokens, metadata")
          .eq("id", conversationId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("chat_messages")
          .select("role, content, metadata")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true }),
      ]);

    // Out of credits — block the turn and let the UI surface the upgrade CTA.
    // Gate on SPENDABLE, not total balance: an active-sub user who turned
    // auto-spend off has purchased credits that are deliberately held back, so a
    // turn they can't actually pay for must not run (and then debit nothing).
    if ((credits.spendable ?? 0) <= 0) {
      // Held back = they HAVE purchased credits but auto-spend is off, so the turn
      // can't draw from them. That's a toggle away from working, not a purchase.
      const heldBack = (credits.purchasedLeft ?? 0) > 0;
      return new Response(
        JSON.stringify({
          error: "out_of_credits",
          message: "You're out of credits.",
          balance: credits.balance ?? 0,
          plan: credits.plan || "free",
          heldBack,
          purchasedDollars: (credits.purchasedLeft ?? 0) * TOPUP_PER_CREDIT_USD,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    if (convError || !conversation) {
      return new Response(JSON.stringify({ error: "Conversation not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    // ── Plan-start synthetic trigger (Phase 2 Day 9) ──
    // Fired by the toolbar PlanCampaignButton + inline PlanIntentSuggestion.
    // Deterministically initializes working_draft + surfaces the first intake
    // card with NO LLM call. Routed here so the classifier doesn't see it —
    // the button click is explicit user intent and needs no inference.
    if (extraMetadata?.intent === "plan_start") {
      console.log("[blot:route] plan_start detected", {
        conversationId,
        userId: user.id,
        mentionedProducts: (mentions?.products || []).length,
        hasExistingDraft: !!conversation?.metadata?.working_draft,
      });
      const planStartBrandKit = await buildBrandKit(supabase, user.id);
      const { data: planStartMetaIntegration } = await supabase
        .from("user_integrations")
        .select("access_token, ad_account_id, metadata")
        .eq("user_id", user.id)
        .eq("platform", "meta")
        .eq("is_active", true)
        .maybeSingle();

      // Persist the user message so it stays in chat history. The visible
      // "Plan a campaign" bubble is intentional: it gives the user a clear
      // anchor for what kicked off the planning flow.
      const { data: planStartUserMessage } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
          metadata: { mentions, intent: "plan_start" },
        })
        .select()
        .single();

      const planStartEncoder = new TextEncoder();
      const planStartStream = new ReadableStream({
        async start(controller) {
          try {
            await runPlanStartTrigger({
              controller,
              encoder: planStartEncoder,
              userMessageRow: planStartUserMessage,
              conversation,
              brandKit: planStartBrandKit,
              metaIntegration: planStartMetaIntegration || null,
              mentions: mentions || {},
              // The user's explicit ask, captured by propose_campaign_start when
              // they named an objective ("plan a traffic campaign for X"). Null
              // for the bare toolbar button → strategist infers from signals.
              objectivePreference: extraMetadata?.objective_preference || null,
              campaignGoal: extraMetadata?.campaign_goal || null,
              supabase,
              userId: user.id,
              conversationId,
            });
          } catch (err) {
            console.error("[plan_start trigger] error:", err);
            try {
              controller.enqueue(
                planStartEncoder.encode(`data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`)
              );
              controller.close();
            } catch (_) {}
          }
        },
      });
      return new Response(planStartStream, { headers: SSE_HEADERS });
    }

    // ── Intake-submit synthetic trigger ──
    // Frontend sends `source: "intake-submit"` + `card_type` after an intake
    // card commits. That's an explicit, deterministic state transition — no
    // need for a conversational LLM. runSyntheticTrigger reuses the strategist
    // module's state-computation helpers (still in src/lib/ai/agents/strategist/)
    // but never invokes the legacy LLM loop.
    const reqUrl = new URL(request.url);

    // Hard-pin to a campaign when asked (Report tab "Chat with Blot") and the
    // conversation isn't already pinned. Mutate the in-memory metadata so the
    // routing below grounds this turn, and persist so future turns stay grounded.
    if (
      pin_campaign_id
      && /^[\w-]+$/.test(pin_campaign_id)
      && conversation
      && !conversation.metadata?.campaign_id
    ) {
      conversation.metadata = { ...(conversation.metadata || {}), campaign_id: pin_campaign_id };
      supabase
        .from("conversations")
        .update({ metadata: conversation.metadata })
        .eq("id", conversationId)
        .then(({ error }) => {
          if (error) console.error("[chat/stream] pin_campaign_id persist failed:", error.message);
        });
    }

    // Per-conversation ad account. When the user picks an account in the
    // in-chat picker, remember it on the conversation so Blot scopes to it for
    // the rest of this chat instead of re-asking. A fresh pick overrides the
    // stored one; the value is validated since it round-trips through the client.
    const pickedAdAccountId =
      extraMetadata?.selectedAdAccountId && /^[\w-]+$/.test(extraMetadata.selectedAdAccountId)
        ? extraMetadata.selectedAdAccountId
        : null;
    if (
      pickedAdAccountId
      && conversation
      && conversation.metadata?.selected_ad_account_id !== pickedAdAccountId
    ) {
      conversation.metadata = {
        ...(conversation.metadata || {}),
        selected_ad_account_id: pickedAdAccountId,
      };
      supabase
        .from("conversations")
        .update({ metadata: conversation.metadata })
        .eq("id", conversationId)
        .then(({ error }) => {
          if (error) console.error("[chat/stream] selected_ad_account_id persist failed:", error.message);
        });
    }
    // A fresh pick wins, else the conversation's remembered account, else null
    // (single-account users + the first multi-account turn, which triggers the picker).
    const effectiveAdAccountId =
      pickedAdAccountId || conversation?.metadata?.selected_ad_account_id || null;

    const campaignIdForRouting = conversation?.metadata?.campaign_id || null;
    const effectiveCardType = card_type || null;
    const isIntakeSubmit = source === "intake-submit" && !!card_type;

    if (isIntakeSubmit) {
      const intakeBrandKit = await buildBrandKit(supabase, user.id);
      const intakeBusinessProfile = await buildBusinessProfile(supabase, user.id, {
        brandKit: intakeBrandKit,
        conversationMetadata: conversation?.metadata || {},
      });

      const { data: intakeUserMessage } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
          metadata: { path: "intake-submit", card_type },
        })
        .select()
        .single();

      const intakeEncoder = new TextEncoder();
      const intakeStream = new ReadableStream({
        async start(controller) {
          try {
            const { runSyntheticTrigger } = await import("@/lib/ai/agents/strategist/syntheticTrigger");
            await runSyntheticTrigger({
              controller,
              encoder: intakeEncoder,
              userMessage: intakeUserMessage || { id: `temp-${reqUrl}`, role: "user", content },
              userMessageContent: content,
              cardType: effectiveCardType,
              brandKit: intakeBrandKit,
              businessProfile: intakeBusinessProfile,
              supabase,
              userId: user.id,
              conversationId,
              conversation,
              userEmail: user.email,
              objective: "SALES",
              pageContext: pageContext || null,
              mentions: mentions || {},
            });
          } catch (err) {
            console.error("[intake-submit trigger] error:", err);
            try {
              controller.enqueue(
                intakeEncoder.encode(
                  `data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`
                )
              );
              controller.close();
            } catch (_) {}
          }
        },
      });
      return new Response(intakeStream, { headers: SSE_HEADERS });
    }

    // ── Mode classification ──
    // Deterministic overrides skip the classifier:
    //   - campaign_id on conversation metadata → ANALYZE (campaign-pinned route)
    //   - mid-plan lock (working_draft has product but no proposal yet) → PLAN
    // Otherwise call classifyMode. We always run the classifier when no
    // override fires — even on @-product mentions — because the classifier's
    // verdict drives the auto-bootstrap decision below (PLAN intent with no
    // working_draft → runPlanStartTrigger, same as the "Plan" button). The
    // @-mention still nudges the mode hint toward PLAN when the classifier
    // is ambiguous, preserving prior behavior for ask-about-product turns.
    const stratWorkingDraft = conversation?.metadata?.working_draft || null;
    const midPlanLock =
      !!stratWorkingDraft?.user_inputs?.product_id_choice &&
      !stratWorkingDraft?.user_inputs?.proposed_at;
    // A plan already exists in this conversation when one was generated
    // (active_plan_id) OR an intake draft is present. Unlocks the
    // new_campaign_intent discrimination + the deterministic two-button card.
    const hasPlanInConversation =
      !!conversation?.metadata?.active_plan_id || !!stratWorkingDraft;
    const mentionedProductsForRouting = Array.isArray(mentions?.products) ? mentions.products : [];
    const hasProductMention = mentionedProductsForRouting.length > 0;

    let earlyClassification = null;
    let earlyClassifiedMode;
    if (campaignIdForRouting) {
      earlyClassifiedMode = MODES.ANALYZE;
    } else if (midPlanLock) {
      earlyClassifiedMode = MODES.PLAN;
    } else {
      earlyClassification = await classifyMode({
        content,
        recentMessages: (history || []).slice(-5),
        metadata: {
          active_plan_id: conversation.metadata?.active_plan_id,
          has_plan_in_conversation: hasPlanInConversation,
          plan_status: conversation.metadata?.plan_status,
          campaign_id: conversation.metadata?.campaign_id,
        },
      }).catch(() => null);
      // Default to CONVERSE when the classifier's verdict is missing or empty.
      // The pre-existing `hasProductMention ? PLAN : CONVERSE` fallback was
      // surprising users — a bare @-mention answering "which one?" would
      // route into auto plan-start. Plan intent is now LLM-judged via the
      // propose_campaign_start tool, which surfaces an inline button the
      // user clicks to enter the planning flow (human-in-the-loop).
      earlyClassifiedMode = earlyClassification?.mode || MODES.CONVERSE;
    }

    // ── New-campaign-while-a-plan-exists short-circuit ──
    // A plan already lives in this conversation and the classifier judged the
    // user wants a SEPARATE/new campaign (not an edit of the current plan).
    // Surface a deterministic "Edit current plan / Start new campaign" card
    // instead of running runBlot — so the decision never depends on the LLM
    // honoring a prompt guard (which it does not when intake context competes).
    // Skipped mid-intake (midPlanLock) and on campaign-pinned chats so we never
    // interrupt an in-progress flow.
    if (
      hasPlanInConversation &&
      !campaignIdForRouting &&
      !midPlanLock &&
      earlyClassification?.new_campaign_intent === true
    ) {
      const ncEncoder = new TextEncoder();
      const ncStream = new ReadableStream({
        async start(controller) {
          try {
            await runNewCampaignChoiceTrigger({
              controller,
              encoder: ncEncoder,
              supabase,
              userId: user.id,
              conversationId,
              content,
              mentions: mentions || {},
            });
          } catch (err) {
            console.error("[new-campaign-choice trigger] error:", err);
            try {
              controller.enqueue(
                ncEncoder.encode(`data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`)
              );
              controller.close();
            } catch (_) {}
          }
        },
      });
      return new Response(ncStream, { headers: SSE_HEADERS });
    }

    // Normalize image URLs from request
    const imageUrlsForMessage =
      Array.isArray(productImagesFromRequest) && productImagesFromRequest.length > 0
        ? productImagesFromRequest.filter((p) => p?.url).map((p) => p.url)
        : Array.isArray(imageUrls)
          ? imageUrls
          : [];

    // Kick off title generation early (runs concurrently with stream)
    const shouldGenerateTitle = !conversation.title && (!history || history.length === 0);
    const titlePromise = shouldGenerateTitle
      ? generateTitle(content).catch((err) => {
          console.error("Title gen failed:", err);
          return null;
        })
      : null;

    const campaignId = conversation.metadata?.campaign_id;
    const notificationCtx = conversation.metadata?.notification_context || null;
    // systemPromptOverride is now only populated for the campaign-pinned route
    // (the one path that still uses runStreamController + buildCampaignAnalystPrompt).
    // Every other turn flows into runBlot, which composes its own prompt via
    // buildBlotPrompt — see src/lib/ai/agents/blot/systemPrompt.js. The notification
    // block is rendered inside runBlot from conversation.metadata.notification_context.
    let systemPromptOverride;
    let brandKit = null;
    let businessProfile = null;
    let shouldWebSearch = false;
    let needsExtendedThinking = false;
    let needsDataConsult = false;
    let needsHelpResponse = false;
    let classifiedMode = earlyClassifiedMode;
    let metaIntegration = null;
    let brandContextForUnified = "";
    let knowledgeBlocksForUnified = "";

    // Load brandKit + meta integration unconditionally. Both dispatch paths
    // (campaign-pinned analyst and unified Blot) consume them — previously
    // these were only loaded in the unified path, which meant campaign-pinned
    // creative-phase turns went through runBlot with brandKit=null and an
    // empty businessContext. Blot rationally concluded "no brand kit on
    // file" because the prompt had nothing to say otherwise. Loading them
    // here keeps both paths honest.
    {
      const [kit, { data: metaInt }] = await Promise.all([
        buildBrandKit(supabase, user.id),
        supabase
          .from("user_integrations")
          .select("access_token, ad_account_id, metadata")
          .eq("user_id", user.id)
          .eq("platform", "meta")
          .eq("is_active", true)
          .not("ad_account_id", "is", null)
          .maybeSingle(),
      ]);
      brandKit = kit;
      metaIntegration = metaInt || null;
      brandContextForUnified = formatBrandKitAsContext(kit);
      businessProfile = await buildBusinessProfile(supabase, user.id, {
        brandKit: kit,
        conversationMetadata: conversation?.metadata || {},
      });
    }

    if (campaignId) {
      // ── Campaign-pinned route ──
      // Out of scope for the unified-agent cutover: campaign-pinned chats keep
      // their strict data-grounded persona (buildCampaignAnalystPrompt) and
      // run on the legacy stream pipeline. See BLOT-UNIFIED-AGENT-PLAN.md →
      // "Out of scope (explicitly)" for the rationale.
      ({ systemPromptOverride } = await buildCampaignAnalystRoute({
        supabase,
        userId: user.id,
        campaignId,
        notificationCtx,
        buildNotificationToolDirective,
      }));
      classifiedMode = MODES.ANALYZE;
    } else {
      // ── Unified Blot agent assembly ──
      // Reuse the earlier classifyMode result; no second LLM call needed.
      const classification = earlyClassification || {
        mode: earlyClassifiedMode,
        knowledge_topics: [],
        needs_web_search: false,
        needs_extended_thinking: false,
        needs_data_consult: false,
        needs_help_response: false,
        discovery: null,
      };

      // Classification-derived flags (brandKit + metaIntegration are
      // already loaded above, unconditionally for both dispatch paths).
      shouldWebSearch = classification.needs_web_search;
      needsExtendedThinking = classification.needs_extended_thinking || false;
      needsDataConsult = classification.needs_data_consult || false;
      needsHelpResponse = classification.needs_help_response || false;
      refreshBenchmarksIfStale(supabase, user.id).catch(() => {});

      // Knowledge block injection from classifier topics
      const businessModel = inferBusinessModel(brandKit);
      for (const topic of classification.knowledge_topics || []) {
        const block = getKnowledgeBlockForTopic(topic, { businessModel });
        if (block) {
          knowledgeBlocksForUnified += `\n${block}`;
        }
      }

      // Campaign selection directive (analyze mode + picker handoff)
      if (classifiedMode === MODES.ANALYZE && extraMetadata?.selectedCampaignId) {
        knowledgeBlocksForUnified += `\n\n[CAMPAIGN SELECTED] The user selected campaign_id: ${extraMetadata.selectedCampaignId}. Call run_campaign_report with this campaign_id directly. Do NOT call list_campaigns again. Do NOT call analyze_ad_performance.`;
      }

      // Ad account selection directive (analyze mode + account picker handoff).
      // The user tapped an account in the in-chat picker; list_campaigns reads
      // the chosen account from ctx and scopes to it — just point the AI at it.
      if (classifiedMode === MODES.ANALYZE && pickedAdAccountId) {
        knowledgeBlocksForUnified += `\n\n[AD ACCOUNT SELECTED] The user picked ad account ${pickedAdAccountId}. Call list_campaigns to show that account's campaigns. Do NOT ask which account again.`;
      }
    }

    // ── Campaign picker → action handoff ──
    // When the user tapped a campaign in the picker (ask_campaign_for_action),
    // the client echoes selectedCampaignId + selectedIntent. Point the AI at
    // the right action tool for this turn. hasCampaignContext is set inside
    // the stream below, driven by the same selectedCampaignId.
    const ACTION_TOOL_FOR_INTENT = {
      pause: "pause_entity",
      resume: "resume_entity",
      scale: "scale_budget",
      duplicate: "duplicate_campaign",
      archive: "archive_entity",
    };
    if (
      extraMetadata?.selectedCampaignId
      && extraMetadata?.selectedIntent
      && ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent]
    ) {
      const tool = ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent];
      const actionHandoffDirective = `\n\n[ACTION HANDOFF]\nThe user picked a campaign to ${extraMetadata.selectedIntent}. Call ${tool} against that campaign immediately with the entity context loaded above. Do NOT call ask_campaign_for_action — the picker already ran.`;
      if (campaignId) systemPromptOverride += actionHandoffDirective;
      else knowledgeBlocksForUnified += actionHandoffDirective;
    }

    // Kick off web search early so it overlaps with DB writes below
    const searchResultsPromise = shouldWebSearch
      ? fetchWebSearchResults(content, {
          businessName: brandKit?.business_name,
          nicheCategory: brandKit?.industry,
        }).catch(() => null)
      : null;

    // Deterministic multi-action detection — see shared/multiActionDetector.js
    const multiActionDirective = buildMultiActionDirective(content);
    if (campaignId) systemPromptOverride += multiActionDirective;
    else knowledgeBlocksForUnified += multiActionDirective;

    // Run DB operations in parallel: mode metadata update + user message insert + userData fetch
    const existingMeta = conversation?.metadata || {};
    const metaUpdatePromise =
      existingMeta.mode !== classifiedMode
        ? supabase
            .from("conversations")
            .update({
              metadata: { ...existingMeta, mode: classifiedMode },
              updated_at: new Date().toISOString(),
            })
            .eq("id", conversationId)
            .eq("user_id", user.id)
        : Promise.resolve();

    const userMessagePromise = supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content,
        metadata: {
          mentions,
          ...(imageUrlsForMessage?.length > 0 && { image_urls: imageUrlsForMessage }),
        },
      })
      .select()
      .single();

    const userDataPromise = systemPromptOverride
      ? Promise.resolve(null)
      : fetchUserData(supabase, user.id, mentions);

    const [_, { data: userMessage, error: userMsgError }, userData] = await Promise.all([
      metaUpdatePromise,
      userMessagePromise,
      userDataPromise,
    ]);

    if (userMsgError) {
      console.error("Failed to save user message:", userMsgError);
      return new Response(JSON.stringify({ error: "Failed to save message" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Page context. `finalSystemPrompt` is only meaningful for the
          // campaign-pinned route (runStreamController). For the runBlot path
          // we populate the parallel `unified*` variables instead — those are
          // passed to buildBlotPrompt as structured context blocks.
          let finalSystemPrompt = systemPromptOverride;
          const VALID_PANELS = ["campaigns", "products", "assets", "canvas", "brandkit", "plan"];
          const hasPlanContext = pageContext?.plan_data && pageContext?.planId;
          const hasValidPanel = pageContext?.panel && VALID_PANELS.includes(pageContext.panel);
          const safeContext = hasPlanContext || hasValidPanel ? pageContext : null;
          let activePlan = null;
          let activePlanId = null;
          let hasCampaignContext = false;
          let pageContextSnapshot = null;
          let unifiedCampaignContext = "";
          let unifiedProductContext = "";
          let unifiedPageSwitch = null;
          let unifiedWebSearchBlock = "";
          if (safeContext) {
            if (hasPlanContext) {
              if (campaignId) finalSystemPrompt += buildPlanContextBlock(safeContext);
              activePlan = safeContext.plan_data;
              activePlanId = /^[\w-]+$/.test(safeContext.planId) ? safeContext.planId : null;
            }
            if (hasValidPanel && safeContext.panel !== "plan") {
              const safeCid =
                safeContext.campaignId && /^[\w-]+$/.test(safeContext.campaignId)
                  ? safeContext.campaignId
                  : null;
              if (safeContext.panel === "campaigns" && safeCid) {
                const campaignCtx = await assembleCampaignContext(supabase, user.id, safeCid, metaIntegration?.access_token || null);
                if (campaignId) {
                  finalSystemPrompt += campaignCtx || `\n\n[PAGE CONTEXT]\nThe user currently has the campaigns panel open. They are viewing campaign ID: ${safeCid}`;
                }
                if (campaignCtx) {
                  hasCampaignContext = true;
                  unifiedCampaignContext = campaignCtx;
                }
                const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeCid);
                const { data: camp } = isUuid
                  ? await supabase.from("campaigns").select("name").eq("id", safeCid).maybeSingle()
                  : await supabase.from("campaigns").select("name").eq("meta_campaign_id", safeCid).maybeSingle();
                pageContextSnapshot = {
                  panel: "campaigns",
                  campaignId: safeCid,
                  label: camp?.name ? `Campaign "${camp.name}"` : "Campaign view",
                };
              } else if (safeContext.panel === "products") {
                const productCtx = await assembleProductContext(supabase, user.id);
                if (campaignId) {
                  finalSystemPrompt += productCtx || `\n\n[PAGE CONTEXT]\nThe user currently has the products panel open.`;
                }
                if (productCtx) unifiedProductContext = productCtx;
                pageContextSnapshot = { panel: "products", label: "Products catalog" };
              } else if (campaignId) {
                finalSystemPrompt += `\n\n[PAGE CONTEXT]\nThe user currently has the ${safeContext.panel} panel open.${safeCid ? ` They are viewing campaign ID: ${safeCid}` : ""}`;
              }
            }
          }

          // Picker-driven campaign context: when the user tapped a campaign
          // in the action picker, the client echoes selectedCampaignId back.
          // Treat that as an ephemeral "campaign is now in context" signal so
          // the real action tools become available this turn.
          if (
            !hasCampaignContext
            && extraMetadata?.selectedCampaignId
            && extraMetadata?.selectedIntent
          ) {
            const pickedCid = /^[\w-]+$/.test(extraMetadata.selectedCampaignId)
              ? extraMetadata.selectedCampaignId
              : null;
            if (pickedCid) {
              const campaignCtx = await assembleCampaignContext(
                supabase,
                user.id,
                pickedCid,
                metaIntegration?.access_token || null,
              );
              if (campaignCtx) {
                if (campaignId) finalSystemPrompt += campaignCtx;
                hasCampaignContext = true;
                unifiedCampaignContext = campaignCtx;
              }
            }
          }

          // Panel-switch detection — when the user moves between a campaign
          // and a product (or between two campaigns) mid-conversation, surface
          // a cross-reference hint.
          if (pageContextSnapshot && conversationId) {
            const { data: prevMsg } = await supabase
              .from("chat_messages")
              .select("metadata")
              .eq("conversation_id", conversationId)
              .eq("role", "assistant")
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const prevCtx = prevMsg?.metadata?.page_context || null;
            const switched =
              prevCtx &&
              (prevCtx.panel !== pageContextSnapshot.panel ||
                prevCtx.campaignId !== pageContextSnapshot.campaignId);
            if (switched) {
              if (campaignId) {
                finalSystemPrompt += [
                  "",
                  "",
                  "[PAGE CONTEXT SWITCH]",
                  `Previously: ${prevCtx.label || "a different view"}`,
                  `Now: ${pageContextSnapshot.label}`,
                  'If the user references "that," "the other one," or something from before, they may mean the previous context. You have the full current context above — when relevant, cross-reference both.',
                ].join("\n");
              }
              unifiedPageSwitch = {
                prevLabel: prevCtx.label || "a different view",
                nextLabel: pageContextSnapshot.label,
              };
            }
          }

          if (searchResultsPromise) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ type: "thinking", step: "Searching the web..." })}\n\n`
              )
            );
            const searchResults = await searchResultsPromise;
            if (searchResults) {
              if (campaignId) finalSystemPrompt += searchResults;
              unifiedWebSearchBlock = searchResults;
            }
          }

          // ── Capture shared images into working_draft ──
          // The user can keep sharing images throughout the chat — #-mentioned
          // library assets AND drag-drop uploads (the client now carries each
          // upload's asset_id through productImages). persistAssetMentions
          // accumulates them onto working_draft.user_inputs.asset_ids so the
          // creative phase sees the FULL live set, not just the snapshot frozen
          // into the plan. No-op when there's no working_draft or nothing new.
          const uploadedAssetIds = (Array.isArray(productImagesFromRequest) ? productImagesFromRequest : [])
            .map((p) => p?.assetId)
            .filter((id) => typeof id === "string" && id);
          if (mentions?.assets?.length || uploadedAssetIds.length) {
            try {
              await persistAssetMentions({
                supabase,
                userId: user.id,
                conversationId,
                conversation,
                mentions,
                extraAssetIds: uploadedAssetIds,
              });
            } catch (persistErr) {
              console.warn("[chat/stream] persistAssetMentions failed:", persistErr?.message);
            }
          }

          // ── Resolve creative-phase context ──
          // Campaign-pinned conversations with a plan in approved or
          // creatives_approved status are in the chat-driven creative editor
          // flow. Those route through runBlot (creative strategist persona,
          // cohort-editing tools) instead of the analyst path. Live/pushed
          // campaigns keep the legacy analyst path with its strict data-
          // grounded persona. Loader returns null when not in creative phase,
          // making this query effectively free on analyst turns.
          let creativePhaseContext = null;
          if (campaignId) {
            try {
              const activeAdIndex = typeof pageContext?.active_ad_index === "number"
                ? pageContext.active_ad_index
                : null;
              creativePhaseContext = await loadCreativePhaseContext({
                supabase,
                userId: user.id,
                campaignId,
                brandKit,
                activeAdIndex,
                // Live set of every image shared in this conversation (kept
                // current by persistAssetMentions above, including uploads).
                // The loader unions this with the plan's frozen asset_ids so
                // mid-flow shares get classified + bound too.
                sharedAssetIds: conversation?.metadata?.working_draft?.user_inputs?.asset_ids || [],
              });
            } catch (err) {
              console.warn("[chat/stream] loadCreativePhaseContext failed:", err?.message);
            }
          }
          const inCreativePhase = !!creativePhaseContext;

          // In creative phase, override the analyze label that classifyMode
          // forces when campaign_id is set on conversation metadata. The
          // override is right for live campaigns (analyst persona) but wrong
          // for the chat-driven creative editor — Blot is BUILDING ads, not
          // analyzing them. Show "Building ads" instead.
          if (inCreativePhase) {
            classifiedMode = MODES.BUILD;
          }

          // ── Final dispatch ──
          if (campaignId && !inCreativePhase) {
            await runStreamController({
              controller,
              encoder,
              userMessage,
              content,
              history: history || [],
              systemPromptOverride: finalSystemPrompt || null,
              userData,
              mentions: mentions || {},
              useTools: Boolean(systemPromptOverride),
              model: model || null,
              aspectRatio: aspectRatio || null,
              layoutId: layoutId || null,
              imageUrls: imageUrlsForMessage || [],
              productImages: productImagesFromRequest || [],
              brandKit,
              businessProfile,
              userId: user.id,
              conversationId,
              conversation,
              supabase,
              userEmail: user.email,
              metaAccessToken: metaIntegration?.access_token || null,
              pixelId: metaIntegration?.metadata?.pixel_id || null,
              adAccountId: metaIntegration?.ad_account_id || null,
              mode: classifiedMode,
              needsExtendedThinking,
              needsDataConsult,
              activePlan,
              activePlanId,
              hasCampaignContext,
              pageContextSnapshot,
            });
          } else {
            const unifiedKnowledge =
              knowledgeBlocksForUnified
              + (unifiedWebSearchBlock || "")
              + (unifiedProductContext ? `\n\n${unifiedProductContext}` : "");

            await runBlot({
              controller,
              encoder,
              userMessage,
              userMessageContent: content,
              history: history || [],
              brandKit,
              businessProfile,
              supabase,
              userId: user.id,
              conversationId,
              conversation,
              userEmail: user.email,
              mode: classifiedMode,
              mentions: mentions || null,
              campaignContext: unifiedCampaignContext,
              businessContext: brandContextForUnified,
              knowledgeBlocks: unifiedKnowledge,
              panel: safeContext?.panel || null,
              panelExtras: "",
              pageSwitch: unifiedPageSwitch,
              hasCampaignContext,
              metaAccessToken: metaIntegration?.access_token || null,
              pixelId: metaIntegration?.metadata?.pixel_id || null,
              adAccountId: metaIntegration?.ad_account_id || null,
              selectedAdAccountId: effectiveAdAccountId,
              activePlan,
              activePlanId,
              pageContextSnapshot,
              needsExtendedThinking,
              model: model || null,
              videoModel: videoModel || null,
              imageModel: imageModel || null,
              creativePhase: creativePhaseContext,
              imageUrls: imageUrlsForMessage || [],
              productImages: productImagesFromRequest || [],
              // Simplified Chat spike: swap the phase machine for one free-thinking
              // LLM loop. Covers BOTH the planning path and the creative phase —
              // runBlot picks the creative-strategist prompt + the image-first
              // creative tools (lock_creative_angles → generate_creative →
              // generate_remaining_creatives) when creativePhase is set. Flag off →
              // byte-identical to the existing (gated) pipeline.
              simpleMode: isSimpleChatEnabled(),
            });
          }

          // Save title generated concurrently with the stream
          if (titlePromise) {
            const title = await titlePromise;
            if (title) {
              await supabase.from("conversations").update({ title }).eq("id", conversationId);
            }
          }
        } catch (error) {
          console.error("Streaming error:", error);
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`)
            );
            controller.close();
          } catch (_) {}
        }
      },
    });

    return new Response(stream, { headers: SSE_HEADERS });
  } catch (error) {
    console.error("Chat Stream API Error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process message", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
