/**
 * Runs the chat stream (SSE): chunks, save assistant message, done event.
 * Keeps route.js thin; single responsibility.
 */

import { randomUUID } from "crypto";
import { chatStream, chatStreamWithTools, generateTitle } from "@/lib/ai";
import { incrementUsage } from "@/lib/utils/rateLimit";
import { toDailyBudgetCents } from "@/lib/ads/business/extractBusinessMetrics";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";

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
 * @param {Object|null} params.brandKit - Structured brand data for tools
 * @param {Object|null} params.businessProfile - Phase A business profile for tools
 * @param {string|null} params.userId - Authenticated user ID for tools
 * @param {string} params.conversationId
 * @param {Object} params.conversation - { id, title, total_tokens, metadata }
 * @param {Object} params.supabase
 * @param {boolean} [params.clearPendingBudgetConfirm] - Clear pending_budget_confirm from metadata
 * @param {string|null} [params.provider] - AI provider name for web search tool
 * @param {boolean} [params.shouldWebSearch] - Whether to include web search tools
 * @param {string|null} [params.userEmail] - User email for per-user rate limiting
 * @param {boolean} [params.suppressBudgetConfirm] - Remove ask_budget_confirm tool this turn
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
  brandKit = null,
  businessProfile = null,
  userId = null,
  conversationId,
  conversation,
  supabase,
  clearPendingBudgetConfirm = false,
  provider = null,
  shouldWebSearch = false,
  userEmail = null,
  suppressBudgetConfirm = false,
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
  safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: "Understanding your request..." })}\n\n`));

  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let toolError = null;

  // If user attached images, append them to the message so the AI knows they're available
  const messageWithImages = imageUrls?.length > 0
    ? `${content}\n\n[User attached ${imageUrls.length} image(s): ${imageUrls.map((url, i) => `image_${i + 1}: ${url}`).join(", ")}]`
    : content;

  const responseStream = useTools
    ? chatStreamWithTools({
        message: messageWithImages,
        history: history || [],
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
        provider,
        shouldWebSearch,
        suppressBudgetConfirm,
      })
    : chatStream({
        message: content,
        mentions,
        userData,
        history: history || [],
        ...(systemPromptOverride && { systemPrompt: systemPromptOverride }),
        model,
      });

  for await (const chunk of responseStream) {
    if (chunk.thinking_delta) {
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_delta", content: chunk.thinking_delta })}\n\n`));
    } else if (chunk.thinking) {
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: chunk.thinking })}\n\n`));
    } else if (chunk.done) {
      fullContent = chunk.content;
      tokens = chunk.tokens || tokens;
      if (chunk.pendingAction) pendingAction = chunk.pendingAction;
      if (chunk.promptForChoice) promptForChoice = chunk.promptForChoice;
      if (chunk.budgetClarification) budgetClarification = chunk.budgetClarification;
    } else if (chunk.promptForChoice) {
      promptForChoice = chunk.promptForChoice;
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "prompt_for_choice", data: promptForChoice })}\n\n`));
    } else if (chunk.tool_error) {
      toolError = chunk.tool_error;
    } else if (chunk.content) {
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk.content })}\n\n`));
    }
  }

  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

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

  let finalContent = fullContent;
  if (!finalContent?.trim() && promptForChoice?.type === "budget_confirm") {
    finalContent = budgetAdequacyMessage
      ? `${budgetAdequacyMessage}\n\nWould you like to continue with this budget, or see other options?`
      : `Your budget is below our recommended range. We recommend **${promptForChoice.recommended_display || "$100/day"}** for reliable results.\n\nWould you like to continue with this budget, or see other options?`;
  }

  const messageMetadata = {
    ...(pendingAction && { pending_action: { id: randomUUID(), ...pendingAction } }),
    ...(promptForChoice && { prompt_for_choice: promptForChoice }),
    ...(toolError && { tool_error: toolError }),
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

  const convUpdates = {
    total_tokens: (conversation.total_tokens || 0) + tokens.total,
    updated_at: new Date().toISOString(),
  };
  const existingMeta = conversation.metadata || {};
  let nextMeta = { ...existingMeta };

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
  if (pendingAction?.action === "approve_image_request" && pendingAction?.payload?.image_request) {
    nextMeta.last_proposed_image_request = pendingAction.payload.image_request;
  } else if (pendingAction?.action === "approve_campaign_draft" && pendingAction?.payload?.draft_summary) {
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
  if (clearPendingBudgetConfirm) {
    const { pending_budget_confirm: _, ...rest } = nextMeta;
    nextMeta = rest;
  }
  if (budgetClarification || pendingAction?.action === "approve_image_request" || pendingAction?.action === "approve_campaign_draft" || (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0) || promptForChoice?.type === "budget_confirm" || clearPendingBudgetConfirm) {
    convUpdates.metadata = nextMeta;
  }
  supabase.from("conversations").update(convUpdates).eq("id", conversationId).then(() => {});

  if (!conversation.title && history?.length === 0) {
    generateTitle(content)
      .then((title) => supabase.from("conversations").update({ title }).eq("id", conversationId))
      .catch((titleError) => console.error("Failed to generate title:", titleError));
  }
}
