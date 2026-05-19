/**
 * Unified Blot agent runner — the single LLM entry point for chat turns.
 *
 * Handles plan / analyze / converse in one loop. The only turn that does NOT
 * route here is the campaign-pinned route (conversation.metadata.campaign_id
 * set), which keeps its strict data-grounding persona via runStreamController.
 *
 * Per turn:
 *   1. computeBlotState — derive hasWorkingDraft / phase / intent.
 *   2. buildBlotPrompt — voice + behavior + conditional context blocks.
 *   3. buildBlotTools  — registry composed from strategist/analyst/converse builders.
 *   4. chatStreamUnified — generator that yields SSE-shaped events.
 *   5. Translate yields to SSE, mirror streamHandler's persistence + metadata.
 */

import { randomUUID } from "crypto";
import { buildBlotPrompt } from "./systemPrompt";
import { buildBlotTools } from "./toolRegistry";
import { chatStreamUnified } from "@/lib/ai/shared/chatRuntime/chatStreamUnified";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { recordUserUsage, incrementUsage } from "@/lib/utils/rateLimit";
import { toDailyBudgetCents } from "@/lib/ads/business/extractBusinessMetrics";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { pickThinkingPhrase } from "@/lib/ai/shared/thinkingPhrases";
import { buildPlanAlertsText } from "@/lib/ads/business/buildPlanAlerts";
import { buildPlanStructureText } from "@/lib/ads/business/buildPlanStructure";

/**
 * Hydrate bare-ID mentions with their product titles so the [MENTIONS]
 * context block can render `"<title>" → product_id: <id>` lines. The
 * client sends mentions as bare ID strings (resolveMentionsFromText
 * shape); without titles the LLM has no human-readable handle and tends
 * to fuzzy-match by name OR invent IDs from slugs.
 *
 * Single Supabase query per turn, no-op when there are no mentions.
 * Skips campaigns/assets for now (chat-mode tools resolve those by id
 * directly and don't benefit from title surfacing yet).
 */
async function hydrateMentionTitles(supabase, userId, mentions) {
  if (!mentions || typeof mentions !== "object") return mentions;
  const productIds = (mentions.products || [])
    .map((m) => (typeof m === "string" ? m : m?.id))
    .filter(Boolean);
  if (productIds.length === 0) return mentions;

  const { data: rows, error } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", userId)
    .in("id", productIds);

  if (error) {
    console.warn("[blot:diag] hydrate_mention_titles failed:", error.message);
    return mentions;
  }

  const titleById = new Map((rows || []).map((r) => [r.id, r.title]));
  const hydratedProducts = (mentions.products || [])
    .map((m) => {
      const id = typeof m === "string" ? m : m?.id;
      if (!id) return null;
      return { id, title: titleById.get(id) || (typeof m === "object" ? m?.title : null) || null };
    })
    .filter(Boolean);

  return { ...mentions, products: hydratedProducts };
}

/**
 * Walk conversation history + this-turn mentions to determine whether the
 * user has ever used @ (products) or # (assets) in this conversation. Pure
 * function, no DB. Both signals are checked from user-message metadata
 * (the same shape resolveMentionsFromText writes when the user sends a
 * message with mentions).
 *
 * The result drives the @ / # education suppression in voice.js — when the
 * user has already used a mention pattern, the LLM must not re-explain it.
 */
function scanMentionHistory(history, currentMentions) {
  const hasMentionsArray = (arr) => Array.isArray(arr) && arr.length > 0;
  const turnHasProducts = (m) => hasMentionsArray(m?.mentions?.products);
  const turnHasAssets = (m) => hasMentionsArray(m?.mentions?.assets);
  // Walk only user messages — assistant turns echo IDs in tool calls but
  // don't reflect the user picking a mention.
  const userTurns = (history || []).filter((m) => m?.role === "user");
  const hasUsedProductMentions =
    hasMentionsArray(currentMentions?.products) ||
    userTurns.some((m) => turnHasProducts(m?.metadata));
  const hasUsedAssetMentions =
    hasMentionsArray(currentMentions?.assets) ||
    userTurns.some((m) => turnHasAssets(m?.metadata));
  return { hasUsedProductMentions, hasUsedAssetMentions };
}

/**
 * Compute the state slice the tool registry and prompt builder need.
 * Pure function — pulls everything from the route handler's assembled context.
 */
export function computeBlotState({ conversation, hasCampaignContext, phase, intent }) {
  const workingDraft = conversation?.metadata?.working_draft || null;
  return {
    hasWorkingDraft: !!workingDraft,
    hasCampaignContext: !!hasCampaignContext,
    workingDraft,
    phase: phase || (workingDraft ? "gather" : null),
    intent: intent || (workingDraft ? "plan_action" : null),
  };
}

/**
 * Main entry point. Mirrors runStrategist's signature so route.js can fork.
 *
 * @param {Object} args
 * @param {ReadableStreamDefaultController} args.controller
 * @param {TextEncoder} args.encoder
 * @param {Object} args.userMessage — persisted chat_messages row
 * @param {string} args.userMessageContent — raw user message text
 * @param {Array}  [args.history]
 * @param {Object} [args.brandKit]
 * @param {Object} [args.businessProfile]
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {Object} args.conversation
 * @param {string} [args.userEmail]
 * @param {string} [args.mode] — "analyze" | "converse"
 * @param {string} [args.campaignContext] — pre-assembled campaign context string
 * @param {string} [args.businessContext] — pre-assembled brand context string
 * @param {string} [args.knowledgeBlocks] — concatenated knowledge blocks + web search
 * @param {string} [args.panel]
 * @param {string} [args.panelExtras]
 * @param {Object} [args.pageSwitch] — { prevLabel, nextLabel }
 * @param {boolean} [args.hasCampaignContext]
 * @param {string} [args.metaAccessToken]
 * @param {string} [args.pixelId]
 * @param {string} [args.adAccountId]
 * @param {Object} [args.activePlan]
 * @param {string} [args.activePlanId]
 * @param {Object} [args.pageContextSnapshot]
 * @param {boolean} [args.needsExtendedThinking]
 * @param {string} [args.model]
 */
export async function runBlot(args) {
  const {
    controller,
    encoder,
    userMessage,
    userMessageContent,
    history = [],
    brandKit = null,
    businessProfile = null,
    supabase,
    userId,
    conversationId,
    conversation,
    mode = "converse",
    campaignContext = "",
    businessContext = "",
    knowledgeBlocks = "",
    panel = null,
    panelExtras = "",
    pageSwitch = null,
    hasCampaignContext = false,
    metaAccessToken = null,
    pixelId = null,
    adAccountId = null,
    activePlan = null,
    activePlanId = null,
    pageContextSnapshot = null,
    needsExtendedThinking = false,
    model = null,
    mentions = null,
  } = args;

  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) {
      return false;
    }
  };
  const emitSSE = (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {}
  };

  // Echo the persisted user message so the client can swap its optimistic
  // bubble for the real row (carries the real id used as the React key).
  emitSSE({ type: "user_message", message: userMessage });
  // Cycling phrase under the mascot during cold-start (~10-15s on first turn).
  emitSSE({ type: "thinking", step: pickThinkingPhrase(mode) });

  const state = computeBlotState({
    conversation,
    hasCampaignContext,
  });

  // Hydrate mention IDs with product titles before they hit the system
  // prompt. Mentions arrive as bare ID strings (resolveMentionsFromText
  // shape); the [MENTIONS] context block needs {id,title} to render usable
  // lines. Without this the LLM sees IDs only, can't tell which product
  // the user meant, and falls back to fuzzy-matching by name OR inventing
  // an ID from a slug (the "invalid_product_id" loop in dogfood). Single
  // DB read per turn, no-op when there are no mentions.
  const hydratedMentions = await hydrateMentionTitles(supabase, userId, mentions);

  // Deterministic conversation-level signal: has the user used @ / # at any
  // point in this conversation? Surface as a flag so the LLM never appends
  // a "Type @ to pick a product" tip when the user has already used the
  // pattern. Replaces a soft prose rule in voice.js with hard data — soft
  // rules drift; data doesn't.
  const mentionHistory = scanMentionHistory(history, hydratedMentions);

  const systemPrompt = buildBlotPrompt({
    workingDraft: state.workingDraft,
    campaignContext,
    panel,
    panelExtras,
    pageSwitch,
    notificationCtx: conversation?.metadata?.notification_context || null,
    businessContext,
    knowledgeBlocks,
    mentions: hydratedMentions,
    mentionHistory,
  });

  const ctx = {
    supabase,
    userId,
    conversationId,
    brandKit,
    businessProfile,
    emitSSE,
    plan: activePlan,
    planId: activePlanId,
    mode: state.hasWorkingDraft ? "plan" : mode,
    metaAccessToken,
    pixelId,
    adAccountId,
    hasCampaignContext,
    userMessage: userMessageContent,
  };

  const tools = buildBlotTools(ctx, state);

  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let toolError = null;
  let planDocument = null;
  let analystCampaignId = null;
  let suggestNewChat = null;
  let recommendations = null;
  let planIntentDetected = null;
  let hadThinking = false;

  try {
    const stream = chatStreamUnified({
      message: userMessageContent,
      history,
      systemPrompt,
      tools,
      model,
      mode: state.hasWorkingDraft ? "plan" : mode,
      needsExtendedThinking,
    });

    for await (const chunk of stream) {
      // thinking → thinking_done transition: when the next chunk isn't a
      // thinking marker, tell the client to retire the indicator.
      if (hadThinking && !chunk.thinking_delta && !chunk.thinking) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
        hadThinking = false;
      }

      if (chunk.thinking_delta) {
        hadThinking = true;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "thinking_delta", content: chunk.thinking_delta })}\n\n`,
          ),
        );
      } else if (chunk.thinking) {
        hadThinking = true;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "thinking", step: chunk.thinking })}\n\n`,
          ),
        );
      } else if (chunk.done) {
        fullContent = chunk.content;
        tokens = chunk.tokens || tokens;
        if (chunk.pendingAction) pendingAction = chunk.pendingAction;
        if (chunk.promptForChoice) promptForChoice = chunk.promptForChoice;
        if (chunk.budgetClarification) budgetClarification = chunk.budgetClarification;
        if (chunk.analystCampaignId) analystCampaignId = chunk.analystCampaignId;
        if (chunk.suggestNewChat) suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.promptForChoice) {
        promptForChoice = chunk.promptForChoice;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "prompt_for_choice", data: promptForChoice })}\n\n`,
          ),
        );
      } else if (chunk.planDocument) {
        planDocument = chunk.planDocument;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "plan_document", data: planDocument })}\n\n`,
          ),
        );
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
      } else if (chunk.suggestNewChat) {
        suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.tool_error) {
        toolError = chunk.tool_error;
      } else if (chunk.recommendations) {
        recommendations = chunk.recommendations;
        console.info("[blot:diag] runBlot: accumulated recommendations chunk", {
          soft_row_count: chunk.recommendations?.soft?.length || 0,
          row_keys: (chunk.recommendations?.soft || []).map((r) => r.key),
        });
      } else if (chunk.planIntentDetected) {
        planIntentDetected = chunk.planIntentDetected;
        console.info("[blot:diag] runBlot: accumulated plan_intent_detected chunk", {
          has_product_context: !!chunk.planIntentDetected.product_context,
          label: chunk.planIntentDetected.label,
        });
      } else if (chunk.content) {
        safeEnqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk.content })}\n\n`),
        );
      }
    }
  } catch (streamError) {
    console.error("[runBlot] Stream generator error:", streamError?.message || streamError);
    if (!fullContent.trim()) {
      fullContent = "I'm having trouble processing that right now. Could you try rephrasing your request?";
      safeEnqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: fullContent })}\n\n`),
      );
    }
  }

  // Per-user usage + platform-wide counter.
  if (tokens.total > 0) {
    if (userId) {
      await recordUserUsage(userId, tokens.completion, supabase, {
        source: model || "unknown",
        model,
        conversationId,
      });
    }
    incrementUsage("chat_tokens", tokens.total);
  }

  // When AI calls set_budget_clarification but not ask_budget_confirm, inject
  // budget_confirm so the UI surfaces chips — same recovery streamHandler does.
  let budgetAdequacyMessage = null;
  if (budgetClarification && !promptForChoice) {
    const { amountCents, period } = budgetClarification;
    const dailyCents = toDailyBudgetCents(amountCents, period) ?? amountCents;
    const adequacy = getBudgetAdequacySuggestion({
      budgetCents: dailyCents,
      budgetPeriod: "daily",
      objective: "OUTCOME_LEADS",
    });
    if (adequacy.message) {
      budgetAdequacyMessage = adequacy.message;
      const budgetDisplay =
        period === "weekly"
          ? `$${(amountCents / 100).toFixed(0)}/week`
          : period === "monthly"
            ? `$${(amountCents / 100).toFixed(0)}/month`
            : period === "lifetime" || period === "total"
              ? `$${(amountCents / 100).toFixed(0)} total`
              : `$${(amountCents / 100).toFixed(0)}/day`;
      promptForChoice = {
        type: "budget_confirm",
        budget_display: budgetDisplay,
        recommended_display: `$${(adequacy.recommendedCents / 100).toFixed(0)}/day`,
        budget_cents: dailyCents,
        recommended_cents: adequacy.recommendedCents,
      };
    }
  }

  let finalContent = stripXmlFromContent(fullContent);
  if (!finalContent?.trim() && promptForChoice?.type === "budget_confirm") {
    finalContent = budgetAdequacyMessage
      ? `${budgetAdequacyMessage}\n\nWould you like to continue with this budget, or see other options?`
      : `Your budget is below our recommended range. We recommend **${promptForChoice.recommended_display || "$100/day"}** for reliable results.\n\nWould you like to continue with this budget, or see other options?`;
  }

  const planAlertsText = planDocument ? buildPlanAlertsText(planDocument.plan_data) : "";
  const planStructureText = planDocument ? buildPlanStructureText(planDocument.plan_data) : "";
  const messageMetadata = {
    ...(mode && mode !== "converse" && { mode }),
    ...(pendingAction && { pending_action: { id: randomUUID(), ...pendingAction } }),
    ...(promptForChoice && { prompt_for_choice: promptForChoice }),
    ...(toolError && { tool_error: toolError }),
    ...(planDocument && {
      plan_id: planDocument.plan_id,
      plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id,
      campaign_name: planDocument.campaign_name,
      plan_alerts_text: planAlertsText,
      plan_structure_text: planStructureText,
    }),
    ...(analystCampaignId && { see_campaign: { campaign_id: analystCampaignId } }),
    ...(suggestNewChat && {
      suggest_new_chat: true,
      detected_product: suggestNewChat.detected_product,
    }),
    ...(pageContextSnapshot && { page_context: pageContextSnapshot }),
    ...(recommendations && { recommendations }),
    ...(planIntentDetected && { plan_intent_detected: planIntentDetected }),
    blot_unified: true,
  };
  console.info("[blot:diag] runBlot: messageMetadata assembled", {
    has_recommendations: !!recommendations,
    recommendations_row_count: recommendations?.soft?.length || 0,
    has_plan_intent_detected: !!planIntentDetected,
    has_plan_document: !!planDocument,
    has_pending_action: !!pendingAction,
    has_prompt_for_choice: !!promptForChoice,
    has_tool_error: !!toolError,
  });
  const hasMetadata = Object.keys(messageMetadata).length > 0;

  // Send done + close stream immediately. DB persist runs in background.
  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: finalContent,
    tokens_prompt: tokens.prompt,
    tokens_completion: tokens.completion,
    tokens_total: tokens.total,
    created_at: new Date().toISOString(),
    ...(hasMetadata && { metadata: messageMetadata }),
  };
  try {
    safeEnqueue(
      encoder.encode(
        `data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`,
      ),
    );
    controller.close();
  } catch (_) {
    // Already closed (client disconnected).
  }

  supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: finalContent,
      tokens_prompt: tokens.prompt,
      tokens_completion: tokens.completion,
      tokens_total: tokens.total,
      ...(hasMetadata && { metadata: messageMetadata }),
    })
    .select()
    .single()
    .then(({ error: aiMsgError }) => {
      if (aiMsgError) console.error("[runBlot] Failed to save assistant message:", aiMsgError);
    });

  const needsMetaUpdate =
    budgetClarification
    || (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0)
    || promptForChoice?.type === "budget_confirm"
    || planDocument?.plan_id
    || analystCampaignId;

  const convUpdates = {
    total_tokens: (conversation.total_tokens || 0) + tokens.total,
    updated_at: new Date().toISOString(),
  };

  if (needsMetaUpdate) {
    // Re-read fresh metadata so we don't overwrite intake_state or other
    // fields written by tools mid-stream.
    const { data: freshConv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .single();
    let nextMeta = { ...(freshConv?.metadata || conversation.metadata || {}) };

    if (budgetClarification) {
      const { amountCents, period } = budgetClarification;
      const dailyCents = toDailyBudgetCents(amountCents, period);
      const storagePeriod = ["weekly", "monthly"].includes(period) ? "daily" : period;
      nextMeta.business_profile = {
        ...(nextMeta.business_profile || {}),
        budgetCents: dailyCents ?? amountCents,
        budgetPeriod: storagePeriod,
      };
    }
    if (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0) {
      nextMeta.pending_product_selection = { image_urls: promptForChoice.image_urls };
    }
    if (promptForChoice?.type === "budget_confirm" && promptForChoice?.budget_cents != null) {
      nextMeta.pending_budget_confirm = {
        budgetCents: promptForChoice.budget_cents,
        recommendedCents: promptForChoice.recommended_cents ?? 10000,
      };
    }
    if (planDocument?.plan_id) {
      nextMeta.active_plan_id = planDocument.plan_id;
    }
    if (analystCampaignId) {
      nextMeta.campaign_id = analystCampaignId;
    }
    convUpdates.metadata = nextMeta;
  }

  supabase.from("conversations").update(convUpdates).eq("id", conversationId).then(() => {});
}
