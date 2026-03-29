/**
 * Runs the chat stream (SSE): chunks, save assistant message, done event.
 * Keeps route.js thin; single responsibility.
 */

import { randomUUID } from "crypto";
import { chatStream, chatStreamWithTools } from "@/lib/ai";
import { recordUserUsage, incrementUsage } from "@/lib/utils/rateLimit";
import { toDailyBudgetCents } from "@/lib/ads/business/extractBusinessMetrics";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { pickThinkingPhrase } from "@/lib/ai/thinkingPhrases";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";

/**
 * @param {Object} params
 * @param {Object} params.controller - ReadableStreamDefaultController
 * @param {TextEncoder} params.encoder
 * @param {Object} params.userMessage - Saved user message
 * @param {string} params.content - User message content
 * @param {Array} params.history - { role, content }[]
 * @param {string|null} params.systemPromptOverride - Campaign analyst prompt or null
 * @param {Object|null} params.userData - For non-campaign stream
 * @param {Object} params.mentions - For non-campaign stream
 * @param {boolean} params.useTools - Use chatStreamWithTools when true
 * @param {string|null} params.model - Preferred model key from registry
 * @param {string|null} params.aspectRatio - User-selected aspect ratio (or null for auto)
 * @param {string|null} params.layoutId - User-selected layout template id (or null)
 * @param {string[]} params.imageUrls - User-uploaded image URLs (passed to tools for vision analysis)
 * @param {Array<{url: string, imageName?: string}>} params.productImages - Product images with names from @mentions
 * @param {Object|null} params.brandKit - Structured brand data for tools
 * @param {Object|null} params.businessProfile - Phase A business profile for tools
 * @param {string|null} params.userId - Authenticated user ID for tools
 * @param {string} params.conversationId
 * @param {Object} params.conversation - { id, title, total_tokens, metadata }
 * @param {Object} params.supabase
 * @param {string|null} [params.userEmail] - User email for per-user rate limiting
 * @param {string} [params.mode] - Classified mode (plan, analyze, execute, converse)
 * @param {boolean} [params.needsExtendedThinking] - Whether the classifier flagged deep reasoning
 */
export async function runStreamController({
  controller,
  encoder,
  userMessage,
  content,
  history,
  systemPromptOverride,
  userData,
  mentions,
  useTools,
  model,
  aspectRatio,
  layoutId = null,
  imageUrls = [],
  productImages = [],
  brandKit = null,
  businessProfile = null,
  userId = null,
  conversationId,
  conversation,
  supabase,
  userEmail = null,
  mode = "converse",
  intakeOptions = null,
  confirmIntakePrompt = false,
  needsExtendedThinking = false,
}) {
  // safeEnqueue: enqueue without throwing when client has disconnected (e.g. navigate away)
  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) {
      return false;
    }
  };

  // emitSSE: lets tool execute() push SSE events mid-execution (e.g. pipeline step progress)
  const emitSSE = (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {
      // stream may have closed (client disconnected)
    }
  };

  safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "user_message", message: userMessage })}\n\n`));
  safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: pickThinkingPhrase(mode) })}\n\n`));

  // Emit intake options early so the client can show IntakeQuestionBlock
  // while the LLM greeting streams (saves ~3-5s of perceived latency)
  if (intakeOptions) {
    const earlyIntake = { type: "intake_questions", ...intakeOptions };
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "prompt_for_choice", data: earlyIntake })}\n\n`));
  }

  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let toolError = null;
  let planDocument = null;
  let planDocumentUpdate = null;
  let analystCampaignId = null;
  let suggestNewChat = null;
  let hadThinking = false;

  // If user attached images, append them to the message so the AI knows they're available
  // Use product names from @mentions when available so the AI can match "edit @MyProduct" to the correct image
  let messageWithImages = imageUrls?.length > 0
    ? `${content}\n\n[User attached ${imageUrls.length} image(s): ${imageUrls.map((url, i) => {
        const product = productImages.find((p) => p.url === url);
        const label = product?.imageName ? `@${product.imageName}` : `image_${i + 1}`;
        return `${label}: ${url}`;
      }).join(", ")}]`
    : content;

  // Enrich history: append image info to user messages that had images attached
  const enrichedHistory = (history || []).map((msg) => {
    if (msg.role !== "user" || !msg.metadata?.image_urls?.length) {
      return { role: msg.role, content: msg.content };
    }
    const urls = msg.metadata.image_urls;
    const imageList = urls.map((url, i) => `image_${i + 1}: ${url}`).join(", ");
    return {
      role: msg.role,
      content: `${msg.content}\n\n[Images attached to this message: ${imageList}]`,
    };
  });

  const responseStream = useTools
    ? chatStreamWithTools({
        message: messageWithImages,
        history: enrichedHistory,
        systemPrompt: systemPromptOverride,
        model,
        aspectRatio,
        layoutId,
        imageUrls: imageUrls || [],
        brandKit,
        businessProfile,
        supabase,
        userId,
        emitSSE,
        conversationId,
        mode,
        needsExtendedThinking,
      })
    : chatStream({
        message: content,
        mentions,
        userData,
        history: enrichedHistory,
        ...(systemPromptOverride && { systemPrompt: systemPromptOverride }),
        model,
        needsExtendedThinking,
      });

  try {
    for await (const chunk of responseStream) {
      // Emit thinking_done when transitioning from thinking to non-thinking content
      if (hadThinking && !chunk.thinking_delta && !chunk.thinking) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
        hadThinking = false;
      }

      if (chunk.thinking_delta) {
        hadThinking = true;
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_delta", content: chunk.thinking_delta })}\n\n`));
      } else if (chunk.thinking) {
        hadThinking = true;
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: chunk.thinking })}\n\n`));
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
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "prompt_for_choice", data: promptForChoice })}\n\n`));
      } else if (chunk.planDocument) {
        planDocument = chunk.planDocument;
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "plan_document", data: planDocument })}\n\n`));
        // Clear thinking indicator since plan card will appear
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
      } else if (chunk.planDocumentUpdate) {
        planDocumentUpdate = chunk.planDocumentUpdate;
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "plan_document_update", data: planDocumentUpdate })}\n\n`));
      } else if (chunk.suggestNewChat) {
        suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.tool_error) {
        toolError = chunk.tool_error;
      } else if (chunk.content) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk.content })}\n\n`));
      }
    }
  } catch (streamError) {
    console.error("[StreamHandler] Stream generator error:", streamError?.message || streamError);
    if (!fullContent.trim()) {
      fullContent = "I'm having trouble processing that right now. Could you try rephrasing your request?";
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: fullContent })}\n\n`));
    }
  }

  // Record per-user usage (DB) + platform-wide counter (monitoring)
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

  // When AI calls set_budget_clarification but not ask_budget_confirm, inject budget_confirm so UI shows chips
  let budgetAdequacyMessage = null;
  if (budgetClarification && !promptForChoice) {
    const { amountCents, period } = budgetClarification;
    const dailyCents = toDailyBudgetCents(amountCents, period) ?? amountCents;
    const adequacy = getBudgetAdequacySuggestion({ budgetCents: dailyCents, budgetPeriod: "daily", objective: "OUTCOME_LEADS" });
    if (adequacy.message) {
      budgetAdequacyMessage = adequacy.message;
      const budgetDisplay = period === "weekly" ? `$${(amountCents / 100).toFixed(0)}/week` : period === "monthly" ? `$${(amountCents / 100).toFixed(0)}/month` : period === "total" ? `$${(amountCents / 100).toFixed(0)} total` : `$${(amountCents / 100).toFixed(0)}/day`;
      promptForChoice = { type: "budget_confirm", budget_display: budgetDisplay, recommended_display: `$${(adequacy.recommendedCents / 100).toFixed(0)}/day`, budget_cents: dailyCents, recommended_cents: adequacy.recommendedCents };
    }
  }

  // Attach intake options for fresh intake (renders IntakeQuestionBlock after greeting)
  if (intakeOptions && !promptForChoice) {
    promptForChoice = { type: "intake_questions", ...intakeOptions };
  }
  // Attach confirmation prompt when intake is suggested but not yet confirmed
  if (confirmIntakePrompt && !promptForChoice) {
    promptForChoice = { type: "confirm_create_campaign" };
  }
  // Clear any premature plan document when intake is active — plan comes from bulk controller after intake answers
  if (intakeOptions && planDocument) {
    console.warn("[StreamHandler] Clearing premature planDocument during fresh intake");
    planDocument = null;
  }

  let finalContent = stripXmlFromContent(fullContent);
  if (!finalContent?.trim() && promptForChoice?.type === "budget_confirm") {
    finalContent = budgetAdequacyMessage
      ? `${budgetAdequacyMessage}\n\nWould you like to continue with this budget, or see other options?`
      : `Your budget is below our recommended range. We recommend **${promptForChoice.recommended_display || "$100/day"}** for reliable results.\n\nWould you like to continue with this budget, or see other options?`;
  }

  const messageMetadata = {
    ...(mode && mode !== "converse" && { mode }),
    ...(pendingAction && { pending_action: { id: randomUUID(), ...pendingAction } }),
    ...(promptForChoice && { prompt_for_choice: promptForChoice }),
    ...(toolError && { tool_error: toolError }),
    ...(planDocument && { plan_id: planDocument.plan_id, plan_data: planDocument.plan_data }),
    ...(planDocumentUpdate && {
      plan_id: planDocumentUpdate.plan_id,
      plan_data: planDocumentUpdate.plan_data,
      plan_update: { plan_id: planDocumentUpdate.plan_id, changed_fields: planDocumentUpdate.changed_fields },
    }),
    ...(analystCampaignId && { see_campaign: { campaign_id: analystCampaignId } }),
    ...(suggestNewChat && { suggest_new_chat: true, detected_product: suggestNewChat.detected_product }),
  };
  const hasMetadata = Object.keys(messageMetadata).length > 0;

  // Send "done" and close stream immediately so client can re-enable input. Persist to DB in background.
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
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`));
    controller.close();
  } catch (_) {
    // controller already closed (client disconnected)
  }

  // Persist in background — client already has optimistic message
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
      if (aiMsgError) console.error("Failed to save assistant message:", aiMsgError);
    });

  const needsMetaUpdate = budgetClarification || pendingAction?.action === "approve_campaign_draft" || (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0) || promptForChoice?.type === "budget_confirm" || planDocument?.plan_id || analystCampaignId;

  const convUpdates = {
    total_tokens: (conversation.total_tokens || 0) + tokens.total,
    updated_at: new Date().toISOString(),
  };

  if (needsMetaUpdate) {
    // Re-read fresh metadata to avoid overwriting intake_state or other fields written by tools during the stream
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
    if (pendingAction?.action === "approve_campaign_draft" && pendingAction?.payload?.draft_summary) {
      const { pending_product_selection, ...metaWithoutPending } = nextMeta;
      nextMeta = {
        ...metaWithoutPending,
        last_proposed_campaign_draft: {
          draft_id: pendingAction.payload.draft_id,
          draft_summary: pendingAction.payload.draft_summary,
        },
      };
    } else if (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0) {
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
