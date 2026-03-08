/**
 * Main Chat Functions
 * Uses the model router for automatic provider config + fallback.
 */

import { generateTextWithFallback, streamTextWithFallback } from "../core";
import { buildMentionContext } from "../core";
import { buildSystemPrompt } from "./prompts";
import { buildBlotTools, buildAgentTools, buildPendingActionFromToolCall } from "../tools/blotCampaignTools";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";

// ── Helpers ──────────────────────────────────────────────────────────

const TOOL_THINKING_STEPS = {
  ask_audience_type: "Asking audience type...",
  ask_budget_confirm: "Confirming budget...",
  set_budget_clarification: "Confirming budget...",
  ask_product_images: "Asking for product images...",
  propose_create_campaign: "Setting up new campaign...",
  propose_campaign_draft: "Building campaign draft...",
  propose_duplicate_campaign: "Duplicating campaign...",
  propose_update_campaign: "Preparing updates...",
  propose_push_campaign: "Preparing to push live...",
  propose_image_request: "Preparing image request...",
  propose_creative_batch: "Generating creative batch...",
  execute_direct_image_edit: "Editing image...",
  analyze_ad_performance: "Pulling performance data...",
  propose_plan_document: "Building your campaign plan...",
  update_plan_document: "Updating campaign plan...",
};

/** Build messages array from history + new user message. Filter out empty content (Anthropic rejects it). */
function toMessages(history, userMessage) {
  const msgs = history
    .filter((m) => m.content && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));
  msgs.push({ role: "user", content: userMessage });
  return msgs;
}

// ── Non-streaming chat ──────────────────────────────────────────────

export async function chat({ message, mentions, userData, history = [] }) {
  const mentionContext = buildMentionContext(mentions, userData);
  const systemPrompt = buildSystemPrompt(mentionContext);

  const { text, usage } = await generateTextWithFallback("chat", {
    system: systemPrompt,
    messages: toMessages(history, message),
  });

  return {
    content: text,
    tokens: {
      prompt: usage?.promptTokens || 0,
      completion: usage?.completionTokens || 0,
      total: usage?.totalTokens || 0,
    },
  };
}

// ── Streaming chat (no tools) ───────────────────────────────────────

export async function* chatStream({ message, mentions, userData, history = [], systemPrompt: systemPromptOverride, model: preferredModel }) {
  const systemPrompt = systemPromptOverride ?? (() => {
    const mentionContext = buildMentionContext(mentions, userData);
    return buildSystemPrompt(mentionContext);
  })();

  const { result } = streamTextWithFallback("chat", {
    system: systemPrompt,
    messages: toMessages(history, message),
    maxTokens: 16000,
  }, preferredModel);

  let fullContent = "";

  for await (const part of result.fullStream) {
    if (part.type === "reasoning-delta") {
      yield { thinking_delta: part.text };
    } else if (part.type === "text-delta") {
      fullContent += part.text;
      yield { content: part.text, done: false };
    }
  }

  const usage = await result.usage;
  yield {
    content: fullContent,
    done: true,
    tokens: {
      prompt: usage?.promptTokens || 0,
      completion: usage?.completionTokens || 0,
      total: usage?.totalTokens || 0,
    },
  };
}

// ── Streaming chat with campaign action tools ────────────────────────

// Intents that benefit from extended thinking (advisory / "agency brain" mode)
const THINKING_INTENTS = new Set([
  "strategic_advice",
  "performance_analysis",
  "budget_strategy",
  "competitive_market",
  "creative_direction",
  "education",
]);

export async function* chatStreamWithTools({ message, history = [], systemPrompt: systemPromptOverride, model: preferredModel, aspectRatio = null, layoutId = null, imageUrls = [], brandKit = null, businessProfile = null, supabase = null, userId = null, emitSSE = null, conversationId = null, intent = "none", agentType = "blottie", lastEditedImageUrl = null }) {
  const tools = buildAgentTools(agentType, {
    userAspectRatio: aspectRatio,
    userLayoutId: layoutId,
    brandKit,
    businessProfile,
    supabase,
    userId,
    emitSSE,
    conversationId,
    requestImageUrls: imageUrls,
    userMessage: message,
    lastEditedImageUrl,
  });
  // openrouter/auto doesn't reliably support tool calling — fall back to chat chain primary
  const toolSafeModel = preferredModel === "auto" ? null : preferredModel;
  // Disable thinking when tools are present — extended thinking + tool use + maxSteps
  // causes the second step (post-tool-result) to silently fail with some SDK/provider combos.
  // Advisory agents (plan, analyst) were always getting thinking, but their tool calls
  // (record_intake_answer, compute_intake_decisions) broke the multi-step flow.
  const hasTools = Object.keys(tools).length > 0;
  const isAdvisoryAgent = agentType && agentType !== "blottie";
  const disableThinking = hasTools
    ? (isAdvisoryAgent || !THINKING_INTENTS.has(intent))
    : (!isAdvisoryAgent && !THINKING_INTENTS.has(intent));
  const providerOptions = disableThinking
    ? { anthropic: { thinking: { type: "disabled" } } }
    : undefined;
  const { result } = streamTextWithFallback("chat", {
    system: systemPromptOverride,
    messages: toMessages(history, message),
    ...(hasTools && { tools, maxSteps: 5 }),
    maxTokens: 16000,
    ...(providerOptions && { providerOptions }),
  }, toolSafeModel);

  let fullContent = "";
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let planDocument = null;
  let planDocumentUpdate = null;
  let imageResult = null;
  let toolStepEmitted = false;
  let lastToolCalls = [];
  let lastToolResults = {};
  let fallbackTokens = null;

  for await (const part of result.fullStream) {
    if (part.type === "reasoning-delta") {
      yield { thinking_delta: part.text };
    } else if (part.type === "text-delta") {
      fullContent += part.text;
      yield { content: part.text, done: false };
    } else if (part.type === "tool-call") {
      console.info(`[Chat] tool-call: ${part.toolName}`);
      lastToolCalls.push({ toolName: part.toolName, args: part.args, toolCallId: part.toolCallId });
      const isProposal = part.toolName.startsWith("propose_");
      const fromToolResult = ["propose_image_request", "propose_campaign_draft", "propose_creative_batch"].includes(part.toolName);
      if (isProposal && !fromToolResult && !toolStepEmitted) {
        pendingAction = buildPendingActionFromToolCall(part);
        toolStepEmitted = true;
      }
      yield { thinking: TOOL_THINKING_STEPS[part.toolName] || "Processing your request..." };
    } else if (part.type === "tool-result") {
      const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
      console.info(`[Chat] tool-result: ${part.toolName}`, output.substring(0, 200));
      lastToolResults[part.toolName] = output;

      try {
        const parsed = JSON.parse(output);

        if (parsed.error) {
          const errMsg = part.toolName === "execute_direct_image_edit"
            ? `\n\n${parsed.error}`
            : null;
          if (errMsg) {
            fullContent += errMsg;
            yield { content: errMsg, done: false };
          } else {
            yield { tool_error: { toolName: part.toolName, error: parsed.error, suggestion: parsed.suggestion } };
          }
        } else if (part.toolName === "execute_direct_image_edit" && parsed.resultImageUrl) {
          imageResult = {
            url: parsed.resultImageUrl,
            originalUrl: parsed.originalImageUrl,
            editType: parsed.editType,
          };
          yield { imageResult };
          if (parsed.display_markdown) {
            const markdown = `\n\n${parsed.display_markdown}\n\n`;
            fullContent += markdown;
            yield { content: markdown, done: false };
          }
        } else if (part.toolName === "propose_image_request" && parsed.image_request) {
          pendingAction = {
            action: "approve_image_request",
            payload: { image_request: parsed.image_request },
            reason: parsed.reason || "User approved image request.",
          };
        } else if (part.toolName === "propose_campaign_draft" && parsed.draft_id) {
          pendingAction = {
            action: "approve_campaign_draft",
            payload: { draft_id: parsed.draft_id, draft_summary: parsed.draft_summary },
            reason: parsed.reason || "User approved campaign draft.",
          };
          const overrideSuggestion = parsed.draft_summary?.override_suggestion_to_surface;
          if (overrideSuggestion && typeof overrideSuggestion === "string") {
            const overrideBlock = `\n\n${overrideSuggestion}\n\n`;
            fullContent += overrideBlock;
            yield { content: overrideBlock, done: false };
          }
        } else if (part.toolName === "propose_campaign_draft" && parsed.prompt_for_choice === "product_selection") {
          promptForChoice = {
            type: "product_selection",
            image_urls: parsed.image_urls || [],
            recommended: parsed.recommended ?? 2,
            message: parsed.message,
            display_text: parsed.display_text || "Select which images to use",
          };
          yield { promptForChoice };
        } else if (part.toolName === "propose_creative_batch" && parsed.experiment_id) {
          pendingAction = {
            action: "approve_creative_batch",
            payload: {
              experiment_id: parsed.experiment_id,
              draft_id: parsed.draft_id,
              creative_batch_summary: parsed.creative_batch_summary,
            },
            reason: parsed.reason || "Creative batch ready for review.",
          };
        } else if (part.toolName === "ask_audience_type" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            display_text: parsed.display_text || "Which describes you?",
          };
          yield { promptForChoice };
        } else if (part.toolName === "ask_budget_confirm" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            display_text: parsed.display_text || "Do you want to continue with this budget?",
            budget_display: parsed.budget_display,
            recommended_display: parsed.recommended_display,
            budget_cents: parsed.budget_cents,
            recommended_cents: parsed.recommended_cents,
          };
          yield { promptForChoice };
        } else if (part.toolName === "ask_product_images" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            display_text: parsed.display_text || "Which applies?",
          };
          yield { promptForChoice };
        } else if (part.toolName === "set_budget_clarification" && parsed.budget_clarification) {
          budgetClarification = parsed.budget_clarification;
        } else if (part.toolName === "propose_plan_document" && parsed.plan_id) {
          planDocument = { plan_id: parsed.plan_id, plan_data: parsed.plan_data };
          yield { planDocument };
        } else if (part.toolName === "update_plan_document" && parsed.plan_id) {
          planDocumentUpdate = { plan_id: parsed.plan_id, plan_data: parsed.plan_data, changed_fields: parsed.changed_fields };
          yield { planDocumentUpdate };
        } else if (parsed.display_markdown) {
          const markdown = `\n\n${parsed.display_markdown}\n\n`;
          fullContent += markdown;
          yield { content: markdown, done: false };
        } else if (parsed.type === "performance_report") {
          const summary = `\n\n*Performance data loaded (${parsed.total_ads} ads, ${parsed.date_range})*\n\n`;
          fullContent += summary;
          yield { content: summary, done: false };
        }
      } catch (_) { }
    } else if (part.type === "tool-error") {
      const errMsg = part.error?.message || String(part.error);
      console.error(`[Chat] tool-error: tool=${part.toolName}`, errMsg);
      yield { tool_error: { toolName: part.toolName, error: errMsg } };
    } else if (part.type === "error") {
      console.error(`[Chat] stream error:`, part.error);
      yield { tool_error: { toolName: "stream", error: part.error?.message || String(part.error) } };
    } else if (part.type === "step-finish") {
      // Multi-step boundary: emit thinking indicator so client stays informed between steps
      if (part.finishReason === "tool-calls") {
        yield { thinking: "Processing..." };
      }
    }
  }

  // ── Multi-step fallback ──────────────────────────────────────────────
  // When maxSteps silently fails to produce follow-up text after tool calls,
  // make a manual continuation call.
  console.info(`[Chat] Stream ended — tools: [${lastToolCalls.map(t => t.toolName).join(", ")}], content: ${fullContent.length} chars, planDocument: ${!!planDocument}`);
  const needsFallback = !fullContent.trim() && lastToolCalls.length > 0
    && !pendingAction && !promptForChoice
    && !planDocument && !planDocumentUpdate;

  if (needsFallback) {
    const toolNames = lastToolCalls.map((t) => t.toolName).join(", ");

    // Regular fallback: tools that didn't produce content
    if (!fullContent.trim() && !planDocument) {
      console.warn(`[Chat] Multi-step fallback triggered: ${toolNames}`);
      try {
        const toolResultContext = lastToolCalls.map((tc) => {
          const res = lastToolResults[tc.toolName] || "{}";
          return `${tc.toolName}(${JSON.stringify(tc.args)}): ${res}`;
        }).join("\n");
        const retrySystem = `${systemPromptOverride}\n\n[CONTINUATION] You already responded to the user's last message by calling tools. Here are the results:\n${toolResultContext}\nContinue the conversation naturally based on these results. Do not re-introduce yourself or repeat anything from earlier messages. IMPORTANT: Do not output any XML, function_calls blocks, or tool invocations — just reply with plain conversational text.`;

        const { result: retryResult } = streamTextWithFallback("chat", {
          system: retrySystem,
          messages: toMessages(history, message),
          maxSteps: 1,
          maxTokens: 16000,
          ...(providerOptions && { providerOptions }),
        }, toolSafeModel);

        let retryContent = "";
        for await (const retryPart of retryResult.fullStream) {
          if (retryPart.type === "text-delta") {
            retryContent += retryPart.text;
          }
        }
        retryContent = stripXmlFromContent(retryContent);
        if (retryContent) {
          fullContent += retryContent;
          yield { content: retryContent, done: false };
        }
        const retryUsage = await retryResult.usage;
        if (!fallbackTokens) fallbackTokens = retryUsage;
      } catch (err) {
        console.error("[Chat] Multi-step fallback failed:", err.message);
      }
    }
  }

  // If plan was created but multi-step failed to produce follow-up text, add a brief message
  if ((planDocument || planDocumentUpdate) && !fullContent.trim()) {
    const fallbackText = planDocument
      ? "Here's your campaign plan — take a look and let me know if you'd like to change anything."
      : "Your plan has been updated.";
    fullContent += fallbackText;
    yield { content: fallbackText, done: false };
  }

  // Sanitize accumulated content to strip any leaked XML
  fullContent = stripXmlFromContent(fullContent);

  const usage = await result.usage;
  const promptTok = (usage?.promptTokens || 0) + (fallbackTokens?.promptTokens || 0);
  const completionTok = (usage?.completionTokens || 0) + (fallbackTokens?.completionTokens || 0);
  yield {
    content: fullContent,
    done: true,
    tokens: {
      prompt: promptTok,
      completion: completionTok,
      total: promptTok + completionTok,
    },
    pendingAction: pendingAction || undefined,
    promptForChoice: promptForChoice || undefined,
    budgetClarification: budgetClarification || undefined,
    planDocument: planDocument || undefined,
    planDocumentUpdate: planDocumentUpdate || undefined,
    imageResult: imageResult || undefined,
    ...((!fullContent?.trim()) && { emptyResponse: true }),
  };
}

// ── Title generation (fast model, no thinking) ──────────────────────

export async function generateTitle(firstMessage) {
  const { text } = await generateTextWithFallback("fast", {
    system: "Generate a short, descriptive title (3-6 words) for a conversation that starts with this message. Just return the title, nothing else.",
    prompt: firstMessage,
    maxTokens: 64,
  });
  return text.trim();
}
