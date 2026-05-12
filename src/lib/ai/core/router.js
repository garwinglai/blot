/**
 * AI Model Router
 * Provides generateTextWithFallback and streamTextWithFallback that
 * automatically retry across a chain of models when one fails.
 */

import { generateText, generateObject, streamText } from "ai";
import { MODELS, CHAINS } from "./modelRegistry";

// ── Helpers ──────────────────────────────────────────────────────────

/** Check if an error is worth retrying on a different model */
function isRetryable(err) {
  const code = err?.statusCode || err?.status;
  const msg = err?.message || "";
  return (
    code === 429 ||                        // rate limited
    code === 402 ||                        // payment / credits
    code === 503 ||                        // service unavailable
    code === 500 ||                        // server error
    msg.includes("credit balance") ||
    msg.includes("rate limit") ||
    msg.includes("overloaded") ||
    msg.includes("quota")
  );
}

// ── Model config resolution ─────────────────────────────────────────

/**
 * Resolve which model config will be used for a tier + preferred model.
 * Exposes provider info before streaming starts (needed for web search tool selection).
 *
 * @param {"fast"|"vision"|"premium"|"chat"} tier
 * @param {string} [preferredModel] - Optional model key override
 * @returns {{ key: string, config: object }}
 */
export function resolveModelConfig(tier, preferredModel) {
  const chain = CHAINS[tier];
  if (!chain?.length) return { key: "claude-sonnet", config: MODELS["claude-sonnet"] };
  const key = preferredModel && MODELS[preferredModel] ? preferredModel : chain[0];
  const config = MODELS[key];
  return { key, config };
}

// ── Non-streaming with fallback ──────────────────────────────────────

/**
 * generateText with automatic fallback across a model chain.
 * @param {"fast"|"vision"|"premium"|"chat"} tier — which fallback chain to use
 * @param {object} options — same options as Vercel AI SDK generateText (minus model)
 * @returns {Promise<object>} generateText result from the first model that succeeds
 */
export async function generateTextWithFallback(tier, options) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  let lastError;

  for (const key of chain) {
    const config = MODELS[key];
    if (!config) {
      console.warn(`[Router] Unknown model key: ${key}, skipping`);
      continue;
    }

    try {
      // console.log(`[Router] generateText → ${key} (${config.label})`);
      const result = await generateText({ ...options, model: config.model });
      return result;
    } catch (err) {
      lastError = err;
      console.warn(`[Router] ${key} failed: ${err.message}. ${isRetryable(err) ? "Trying next..." : "Not retryable."}`);
      if (!isRetryable(err)) throw err;
    }
  }

  throw lastError;
}

// ── Structured object generation with fallback ───────────────────────

/**
 * generateObject with automatic fallback across a model chain.
 * @param {"fast"|"chat"|"vision"|"premium"} tier
 * @param {object} options — same as Vercel AI SDK generateObject (minus model)
 * @returns {Promise<{ object: T }>} Parsed and validated object
 */
export async function generateObjectWithFallback(tier, options) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  // AI SDK v6 experimental_repairText: invoked when the model returns text
  // that fails JSON parsing (trailing prose, missing brace, code-fence wrap,
  // etc.). The repair function returns a corrected string for one more
  // parse attempt before AI SDK throws NoObjectGeneratedError. Catches the
  // "almost-valid JSON" class of failures without a full retry round-trip.
  // Only used when the caller didn't already pass their own.
  const enrichedOptions = {
    experimental_repairText: defaultRepairText,
    ...options,
  };

  let lastError;
  for (const key of chain) {
    const config = MODELS[key];
    if (!config) continue;
    try {
      const result = await generateObject({ ...enrichedOptions, model: config.model });
      return result;
    } catch (err) {
      lastError = err;
      if (!isRetryable(err)) throw err;
    }
  }
  throw lastError;
}

/**
 * Strip common LLM wrappers around JSON so AI SDK's parser can succeed
 * on a second pass: markdown code fences, leading/trailing prose, BOM.
 * Returns the original text unchanged when no obvious repair applies —
 * AI SDK will then throw NoObjectGeneratedError as usual.
 */
async function defaultRepairText({ text }) {
  if (typeof text !== "string") return text;
  let t = text.trim();
  // Strip leading code fence (```json ... ``` or ``` ... ```)
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)```$/);
  if (fence) t = fence[1].trim();
  // Find the outermost JSON object boundaries and discard anything outside.
  // Handles "Here's the JSON: {...}" and "{...} Hope that helps!"
  const firstBrace = t.indexOf("{");
  const lastBrace = t.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    t = t.slice(firstBrace, lastBrace + 1);
  }
  return t;
}

// ── Streaming with fallback + reasoning ──────────────────────────────

/**
 * streamText using the primary model in a chain, with its provider-specific
 * reasoning config injected automatically.
 *
 * Returns { result, config, modelKey } so the caller knows whether
 * reasoning tokens will stream (config.reasoningStreams).
 *
 * @param {"chat"|"fast"|"vision"|"premium"} tier
 * @param {object} options — same options as Vercel AI SDK streamText (minus model + providerOptions)
 * @param {string} [preferredModel] — optional model key to use instead of the chain's primary
 */
export function streamTextWithFallback(tier, options, preferredModel) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  const key = preferredModel && MODELS[preferredModel] ? preferredModel : chain[0];
  const config = MODELS[key];

  // console.log(`[Router] streamText → ${key} (${config.label}) | preferred=${preferredModel || "none"} tier=${tier}`);

  // Caller providerOptions override config (e.g. disabling thinking for tool streams)
  const hasTools = options.tools && Object.keys(options.tools).length > 0;
  const mergedProviderOptions = hasTools
    ? { ...config.providerOptions, ...options.providerOptions }
    : { ...options.providerOptions, ...config.providerOptions };

  const result = streamText({
    ...options,
    model: config.model,
    providerOptions: mergedProviderOptions,
  });

  return { result, config, modelKey: key };
}
