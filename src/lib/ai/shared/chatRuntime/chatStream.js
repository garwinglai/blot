import { streamTextWithFallback, buildMentionContext } from "../../core";
import { buildSystemPrompt } from "./prompts";
import { toMessages } from "./constants";

export async function* chatStream({
  message,
  mentions,
  userData,
  history = [],
  systemPrompt: systemPromptOverride,
  model: preferredModel,
  needsExtendedThinking = false,
}) {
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
