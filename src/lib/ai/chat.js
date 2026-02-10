/**
 * Main Chat Functions
 * Uses the model router for automatic provider config + fallback.
 */

import { generateTextWithFallback, streamTextWithFallback } from "./router";
import { buildMentionContext } from "./context";
import { buildSystemPrompt } from "./prompts";
import { buildBlotTools, buildPendingActionFromToolCall } from "./tools/blotCampaignTools";

// ── Helpers ──────────────────────────────────────────────────────────

const TOOL_THINKING_STEPS = {
  propose_create_campaign: "Setting up new campaign...",
  propose_duplicate_campaign: "Duplicating campaign...",
  propose_update_campaign: "Preparing updates...",
  propose_push_campaign: "Preparing to push live...",
  generate_ad_image: "Generating image...",
  // Phase 3 tools (added as they're implemented)
  generate_creative_test: "Generating your creative test batch...",
  generate_clean_ad: "Generating clean ad creatives...",
  generate_winner_variations: "Creating variations of your winning angle...",
  edit_ad_text: "Updating text...",
  edit_ad_image: "Editing image...",
  swap_product: "Swapping product image...",
  propose_launch_ads: "Preparing ad launch...",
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

export async function* chatStreamWithTools({ message, history = [], systemPrompt: systemPromptOverride, model: preferredModel, imageModel = null, aspectRatio = null, brandKit = null, supabase = null, userId = null }) {
  const tools = buildBlotTools(imageModel, aspectRatio, brandKit, supabase, userId);
  // openrouter/auto doesn't reliably support tool calling — fall back to chat chain primary
  const toolSafeModel = preferredModel === "auto" ? null : preferredModel;
  const { result } = streamTextWithFallback("chat", {
    system: systemPromptOverride,
    messages: toMessages(history, message),
    tools,
    maxSteps: 2, // Allow: tool call -> tool result -> AI response about result
    maxTokens: 16000,
  }, toolSafeModel);

  let fullContent = "";
  let pendingAction = null;
  let toolStepEmitted = false;

  for await (const part of result.fullStream) {
    if (part.type === "reasoning-delta") {
      yield { thinking_delta: part.text };
    } else if (part.type === "text-delta") {
      fullContent += part.text;
      yield { content: part.text, done: false };
    } else if (part.type === "tool-call") {
      console.log(`[Chat] tool-call: ${part.toolName}`);
      const isProposal = part.toolName.startsWith("propose_");
      if (isProposal && !toolStepEmitted) {
        pendingAction = buildPendingActionFromToolCall(part);
        toolStepEmitted = true;
      }
      yield { thinking: TOOL_THINKING_STEPS[part.toolName] || "Working..." };
    } else if (part.type === "tool-result") {
      // Handle immediate-execution tool results directly (don't rely on maxSteps)
      const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
      console.log(`[Chat] tool-result: ${part.toolName} | output=${output?.slice(0, 200)}`);

      try {
        const parsed = JSON.parse(output);

        if (parsed.error) {
          // All tools return { error } on failure
          const errMsg = `\n\n${part.toolName} failed: ${parsed.error}`;
          fullContent += errMsg;
          yield { content: errMsg, done: false };
        } else if (parsed.display_markdown) {
          // Tools that return display_markdown (creative_test, winner_variations, edit_ad_text, edit_ad_image)
          const markdown = `\n\n${parsed.display_markdown}\n\n`;
          fullContent += markdown;
          yield { content: markdown, done: false };
        } else if (parsed.image_url && part.toolName === "generate_ad_image") {
          // Legacy: generate_ad_image returns image_url without display_markdown
          const markdown = `\n\n![Generated image](${parsed.image_url})\n\n`;
          fullContent += markdown;
          yield { content: markdown, done: false };
        } else if (parsed.type === "performance_report") {
          // Performance reports — let the AI interpret the data
          const summary = `\n\n*Performance data loaded (${parsed.total_ads} ads, ${parsed.date_range})*\n\n`;
          fullContent += summary;
          yield { content: summary, done: false };
        }
      } catch (_) {}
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
