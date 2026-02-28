/**
 * Main Chat Functions
 * Uses the model router for automatic provider config + fallback.
 */

import { generateTextWithFallback, streamTextWithFallback } from "../core";
import { buildMentionContext } from "../core";
import { buildSystemPrompt } from "./prompts";
import { buildBlotTools, buildPendingActionFromToolCall } from "../tools/blotCampaignTools";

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

export async function* chatStreamWithTools({ message, history = [], systemPrompt: systemPromptOverride, model: preferredModel, aspectRatio = null, layoutId = null, imageUrls = [], brandKit = null, businessProfile = null, supabase = null, userId = null, emitSSE = null, conversationId = null, suppressBudgetConfirm = false, intent = "none" }) {
  const tools = buildBlotTools(aspectRatio, layoutId, brandKit, businessProfile, supabase, userId, emitSSE, conversationId, imageUrls, message, suppressBudgetConfirm);
  // openrouter/auto doesn't reliably support tool calling — fall back to chat chain primary
  const toolSafeModel = preferredModel === "auto" ? null : preferredModel;
  // Disable thinking for fast intents (campaign intake, discovery, general);
  // keep it for advisory intents where quality matters.
  const disableThinking = !THINKING_INTENTS.has(intent);
  const providerOptions = disableThinking
    ? { anthropic: { thinking: { type: "disabled" } } }
    : undefined;
  const { result } = streamTextWithFallback("chat", {
    system: systemPromptOverride,
    messages: toMessages(history, message),
    tools,
    maxSteps: 5,
    maxTokens: 16000,
    ...(providerOptions && { providerOptions }),
  }, toolSafeModel);

  let fullContent = "";
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let toolStepEmitted = false;

  for await (const part of result.fullStream) {
    if (part.type === "reasoning-delta") {
      yield { thinking_delta: part.text };
    } else if (part.type === "text-delta") {
      fullContent += part.text;
      yield { content: part.text, done: false };
    } else if (part.type === "tool-call") {
      const isProposal = part.toolName.startsWith("propose_");
      const fromToolResult = ["propose_image_request", "propose_campaign_draft", "propose_creative_batch"].includes(part.toolName);
      if (isProposal && !fromToolResult && !toolStepEmitted) {
        pendingAction = buildPendingActionFromToolCall(part);
        toolStepEmitted = true;
      }
      yield { thinking: TOOL_THINKING_STEPS[part.toolName] || "Processing your request..." };
    } else if (part.type === "tool-result") {
      const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);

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
      console.error(`[Chat] tool-error: tool=${part.toolName}`, part.error?.message || part.error);
    } else if (part.type === "error") {
      console.error(`[Chat] stream error:`, part.error);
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
    pendingAction: pendingAction || undefined,
    promptForChoice: promptForChoice || undefined,
    budgetClarification: budgetClarification || undefined,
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
