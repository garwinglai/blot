/**
 * Main Chat Functions
 * Uses the model router for automatic provider config + fallback.
 */

import { generateTextWithFallback, streamTextWithFallback } from "../core";
import { buildMentionContext } from "../core";
import { buildSystemPrompt } from "./prompts";
import { buildToolsForMode } from "../tools/buildToolsForMode";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";

// Phase 4E: tool names whose results return { pending_action } for the
// unified CampaignActionApprovalCard. Keep this in sync with buildToolsForMode.
const CAMPAIGN_ACTION_TOOLS = new Set([
  "pause_entity",
  "resume_entity",
  "scale_budget",
  "duplicate_campaign",
  "recommend_revert_scale",
  "archive_entity",
]);

// ── Helpers ──────────────────────────────────────────────────────────

const TOOL_THINKING_STEPS = {
  ask_audience_type: "Asking audience type...",
  ask_budget_confirm: "Confirming budget...",
  set_budget_clarification: "Confirming budget...",
  ask_product_images: "Asking for product images...",
  list_campaigns: "Loading your campaigns...",
  analyze_ad_performance: "Pulling performance data...",
  propose_plan_document: "Building your campaign plan...",
  propose_plan_edit: "Evaluating your changes...",
  consult_product_catalog: "Loading your products...",
  consult_budget_assessment: "Running budget analysis...",
  consult_campaign_summary: "Pulling campaign overview...",
  consult_brand_context: "Loading your brand kit...",
  confirm_campaign_intent: "Getting ready...",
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

export async function* chatStream({ message, mentions, userData, history = [], systemPrompt: systemPromptOverride, model: preferredModel, needsExtendedThinking = false }) {
  const systemPrompt = systemPromptOverride ?? (() => {
    const mentionContext = buildMentionContext(mentions, userData);
    return buildSystemPrompt(mentionContext);
  })();

  // Reduce thinking budget for simple conversational messages
  const reducedThinking = !needsExtendedThinking;
  const providerOptions = reducedThinking
    ? { anthropic: { thinking: { type: "enabled", budgetTokens: 1024 } } }
    : undefined;

  const { result } = streamTextWithFallback("chat", {
    system: systemPrompt,
    messages: toMessages(history, message),
    maxTokens: 16000,
    ...(providerOptions && { providerOptions }),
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

  let usage;
  try { usage = await result.usage; }
  catch (_) { console.warn("[Chat] result.usage rejected:", _?.message); usage = null; }

  if (!usage?.completionTokens && fullContent.length > 0) {
    const estimatedCompletion = Math.ceil(fullContent.length / 4);
    const inputText = (systemPrompt || "") + message + (history || []).map(h => h.content).join("");
    const estimatedPrompt = Math.ceil(inputText.length / 4);
    console.warn(`[Chat] SDK usage unavailable, estimating: ~${estimatedPrompt}+${estimatedCompletion} tokens`);
    usage = { promptTokens: estimatedPrompt, completionTokens: estimatedCompletion, totalTokens: estimatedPrompt + estimatedCompletion };
  }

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

// Modes/intents that benefit from extended thinking (advisory / "agency brain" mode)
const THINKING_INTENTS = new Set([
  "converse",
  "strategic_advice",
  "performance_analysis",
  "budget_strategy",
  "competitive_market",
  "creative_direction",
  "education",
]);

export async function* chatStreamWithTools({ message, history = [], systemPrompt: systemPromptOverride, model: preferredModel, aspectRatio = null, layoutId = null, imageUrls = [], brandKit = null, businessProfile = null, supabase = null, userId = null, emitSSE = null, conversationId = null, mode = "converse", needsExtendedThinking = false, metaAccessToken = null, pixelId = null, adAccountId = null, needsDataConsult = false, activePlan = null, activePlanId = null, hasCampaignContext = false }) {
  const tools = buildToolsForMode(mode, {
    userAspectRatio: aspectRatio,
    userLayoutId: layoutId,
    brandKit,
    businessProfile,
    supabase,
    userId,
    emitSSE,
    conversationId,
    userMessage: message,
    metaAccessToken,
    pixelId,
    adAccountId,
    needsDataConsult,
    plan: activePlan,
    planId: activePlanId,
    hasCampaignContext,
  });
  // openrouter/auto doesn't reliably support tool calling — fall back to chat chain primary
  const toolSafeModel = preferredModel === "auto" ? null : preferredModel;
  // Disable thinking when tools are present — extended thinking + tool use + maxSteps
  // causes the second step (post-tool-result) to silently fail with some SDK/provider combos.
  // Modes with tools (plan, analyze, execute) disable thinking; converse mode enables it
  // for advisory-style intents. Reduce budget for simple converse to speed up TTFT.
  const hasTools = Object.keys(tools).length > 0;
  const disableThinking = hasTools
    ? true
    : !THINKING_INTENTS.has(mode);
  const reducedThinking = !disableThinking && mode === "converse" && !needsExtendedThinking;
  // Phase 4E.3: always allow parallel tool calls on turns with tools.
  // Without this, Claude defaults to single-tool-per-step and leans toward
  // "I'll do X first, then Y" — which breaks the multi-action UX.
  const baseAnthropic = hasTools ? { disable_parallel_tool_use: false } : {};
  const providerOptions = disableThinking
    ? { anthropic: { ...baseAnthropic, thinking: { type: "disabled" } } }
    : reducedThinking
      ? { anthropic: { ...baseAnthropic, thinking: { type: "enabled", budgetTokens: 1024 } } }
      : hasTools
        ? { anthropic: baseAnthropic }
        : undefined;
  const { result } = streamTextWithFallback("chat", {
    system: systemPromptOverride,
    messages: toMessages(history, message),
    ...(hasTools && { tools, maxSteps: 5 }),
    maxTokens: 16000,
    ...(providerOptions && { providerOptions }),
  }, toolSafeModel);

  let fullContent = "";
  let pendingAction = null; // Set from tool results (plan edits, creative approvals)
  // Phase 4E.2: collect multiple campaign_action pending_actions across tool
  // calls within one turn. If the user asks for "pause AND duplicate", the
  // AI fires both tools. We accumulate their payloads and, when >1, wrap
  // into a multi_action payload the MultiActionApprovalCard renders as a
  // row-per-action card with per-row approve/deny + one submit button.
  const campaignActionPayloads = [];
  let promptForChoice = null;
  let budgetClarification = null;
  let planDocument = null;
  let analystCampaignId = null;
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
      yield { thinking: TOOL_THINKING_STEPS[part.toolName] || "Processing your request..." };
    } else if (part.type === "tool-result") {
      const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
      console.info(`[Chat] tool-result: ${part.toolName}`, output.substring(0, 200));
      lastToolResults[part.toolName] = output;

      try {
        const parsed = JSON.parse(output);

        if (parsed.error) {
          yield { tool_error: { toolName: part.toolName, error: parsed.error, suggestion: parsed.suggestion } };
        } else if (
          (part.toolName === "list_campaigns"
            || part.toolName === "consult_campaign_summary"
            || part.toolName === "ask_campaign_for_action")
          && parsed.prompt_for_choice
        ) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            campaigns: parsed.campaigns || [],
            display_text: parsed.display_text || "Which campaign do you want to review?",
            // Phase 4I.4: intent is set only by ask_campaign_for_action. The
            // picker UI reads it to decide how to phrase the follow-up message
            // ("Pause ..." vs the analyze-mode "Review campaign ...").
            ...(parsed.intent && { intent: parsed.intent }),
          };
          yield { promptForChoice };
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
        } else if (part.toolName === "confirm_campaign_intent" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            discovery: parsed.discovery,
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
        } else if (part.toolName === "propose_plan_edit" && parsed.pending_action) {
          pendingAction = parsed.pending_action;
          yield { pendingAction };
        } else if (CAMPAIGN_ACTION_TOOLS.has(part.toolName) && parsed.pending_action) {
          // Phase 4E: pause/resume/scale/duplicate/revert tools return the same
          // pending_action shape. Without this branch the tool result is dropped
          // and the approval card never surfaces — AI just narrates the action.
          campaignActionPayloads.push(parsed.pending_action);
          if (campaignActionPayloads.length === 1) {
            pendingAction = campaignActionPayloads[0];
          } else {
            // Multi-action: combine into a single pending_action that the
            // MultiActionApprovalCard renders as a row-per-proposal.
            pendingAction = {
              action: "multi_action",
              reason: "Multiple actions proposed. Approve or deny each individually, then Submit.",
              payload: {
                actions: campaignActionPayloads.map((pa, i) => ({
                  // Stable index key for per-row state on the client
                  row_id: String(i),
                  ...pa.payload,
                })),
              },
            };
          }
          yield { pendingAction };
        } else if (part.toolName === "suggest_new_campaign" && parsed.suggest_new_chat) {
          yield { suggestNewChat: { detected_product: parsed.detected_product, reason: parsed.reason } };
        } else if (parsed.display_markdown) {
          const markdown = `\n\n${parsed.display_markdown}\n\n`;
          fullContent += markdown;
          yield { content: markdown, done: false };
        } else if (parsed.type === "performance_report") {
          if (parsed.campaign_id && parsed.campaign_id !== "all") {
            analystCampaignId = parsed.campaign_id;
          }
          if (parsed.status === "no_data") {
            const noDataMsg = `\n\n*${parsed.message || "No performance data found."}*\n\n`;
            fullContent += noDataMsg;
            yield { content: noDataMsg, done: false };
          } else {
            const summary = `\n\n*Performance data loaded (${parsed.total_ads} ads, ${parsed.date_range})*\n\n`;
            fullContent += summary;
            yield { content: summary, done: false };
          }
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

  // Consult tools return data the AI must synthesize into text.
  // If the model produced only brief preamble but no substantive follow-up, trigger continuation.
  const consultTools = lastToolCalls.filter(t => t.toolName.startsWith("consult_"));
  const hasConsultResults = consultTools.length > 0 && consultTools.some(t => lastToolResults[t.toolName]);
  const contentTooShort = fullContent.trim().length < 150;

  const needsFallback = lastToolCalls.length > 0
    && !pendingAction && !promptForChoice
    && !planDocument
    && (!fullContent.trim() || (hasConsultResults && contentTooShort));

  if (needsFallback) {
    const toolNames = lastToolCalls.map((t) => t.toolName).join(", ");

    if (!planDocument) {
      console.warn(`[Chat] Multi-step fallback triggered: ${toolNames} (content: ${fullContent.length} chars)`);
      try {
        const toolResultContext = lastToolCalls.map((tc) => {
          const res = lastToolResults[tc.toolName] || "{}";
          return `${tc.toolName}(${JSON.stringify(tc.args)}): ${res}`;
        }).join("\n");
        const preambleNote = fullContent.trim()
          ? `\nYou already said: "${fullContent.trim()}" — do NOT repeat this. Continue from where you left off.`
          : "";
        const retrySystem = `${systemPromptOverride}\n\n[CONTINUATION] You already called tools for the user's last message. Here are the results:\n${toolResultContext}${preambleNote}\nRespond naturally based on the tool results. Do not re-introduce yourself or narrate what you did. IMPORTANT: Do not output any XML, function_calls blocks, or tool invocations — just reply with plain conversational text.`;

        // Use fast tier (Haiku) for the continuation. The retry is just
        // "write a short acknowledgment based on these tool results" — no
        // tool calls, no reasoning, no synthesis. Haiku does this 5-10×
        // faster than Sonnet, which cuts ~3-5s off every fallback turn.
        // maxTokens dropped from 16000 → 1000 because the response shouldn't
        // need more (and Haiku's token cost matters less but discipline helps).
        // Force "claude-haiku" rather than letting the fast chain's primary
        // (o4-mini) take it: the retry prompt names the tool that just ran +
        // its raw args, which makes reasoning models like o4-mini emit a
        // tool-call in their harmony channel format as plain text. Haiku
        // produces clean prose for this acknowledgment task.
        const { result: retryResult } = streamTextWithFallback("fast", {
          system: retrySystem,
          messages: toMessages(history, message),
          maxSteps: 1,
          maxTokens: 1000,
          ...(providerOptions && { providerOptions }),
        }, "claude-haiku");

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

  // ── No-output retry ─────────────────────────────────────────────────
  // When the model returned absolutely nothing (zero text, zero tool calls),
  // retry once without tools, then fall back to a hardcoded message.
  if (!fullContent.trim() && lastToolCalls.length === 0
    && !pendingAction && !promptForChoice
    && !planDocument) {
    console.warn("[Chat] No output generated — retrying without tools");
    try {
      const { result: retryResult } = streamTextWithFallback("chat", {
        system: systemPromptOverride,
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
      let retryUsage;
      try { retryUsage = await retryResult.usage; }
      catch (_) { retryUsage = null; }
      if (!fallbackTokens) fallbackTokens = retryUsage;
    } catch (err) {
      console.error("[Chat] No-output retry failed:", err.message);
    }
    // If retry also produced nothing, yield a hardcoded fallback
    if (!fullContent.trim()) {
      const hardcodedFallback = "I'm having trouble processing that right now. Could you try rephrasing your request?";
      fullContent += hardcodedFallback;
      yield { content: hardcodedFallback, done: false };
    }
  }

  // If confirm_campaign_intent was called but no text was written, emit a safe 2nd-person
  // default. Never use discovery.summary here — that field is internal context fed to
  // downstream AI prompts and is commonly written in 3rd person ("User wants to...").
  if (promptForChoice?.type === "confirm_start_intake" && !fullContent.trim()) {
    const fallbackText = "Let's get your campaign planned out.";
    fullContent += fallbackText;
    yield { content: fallbackText, done: false };
  }

  // If plan was created but multi-step failed to produce follow-up text, add a brief message
  if (planDocument && !fullContent.trim()) {
    const fallbackText = "Let me know if you have questions or would like to change anything.";
    fullContent += fallbackText;
    yield { content: fallbackText, done: false };
  }

  // Sanitize accumulated content to strip any leaked XML
  fullContent = stripXmlFromContent(fullContent);

  let usage;
  try { usage = await result.usage; }
  catch (_) { console.warn("[Chat] result.usage rejected:", _?.message); usage = null; }

  if (!usage?.completionTokens && fullContent.length > 0) {
    const estimatedCompletion = Math.ceil(fullContent.length / 4);
    const inputText = (systemPromptOverride || "") + message + (history || []).map(h => h.content).join("");
    const estimatedPrompt = Math.ceil(inputText.length / 4);
    console.warn(`[Chat] SDK usage unavailable, estimating: ~${estimatedPrompt}+${estimatedCompletion} tokens`);
    usage = { promptTokens: estimatedPrompt, completionTokens: estimatedCompletion, totalTokens: estimatedPrompt + estimatedCompletion };
  }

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
    analystCampaignId: analystCampaignId || undefined,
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
