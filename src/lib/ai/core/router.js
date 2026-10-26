/**
 * AI Model Router
 * Provides generateTextWithFallback and streamTextWithFallback that
 * automatically retry across a chain of models when one fails.
 */

import { nativeObjectSchema, withNativeOutput } from "./nativeJson";
import { generateText, generateObject, streamText } from "ai";
import { MODELS, CHAINS } from "./modelRegistry";
import { recordLLMUsage } from "@/lib/billing/credits";
import { getUsageMeter } from "@/lib/billing/usageContext";
import { costFromProviderMetadata } from "@/lib/billing/usage";
import { sanitizeOutgoingMessages } from "./sanitizeToolCalls";

/**
 * Wraps a caller's `prepareStep` (if any) so the sanitizer always runs LAST —
 * whatever the caller returns still has to be a legal request.
 */
function withToolCallSanitizer(callerPrepareStep) {
  return async (options) => {
    const overrides = callerPrepareStep ? (await callerPrepareStep(options)) || {} : {};
    const source = overrides.messages ?? options.messages;
    const { messages, repaired, dropped } = sanitizeOutgoingMessages(source);
    if (repaired.length || dropped.length) {
      // Loud on purpose. A dropped call means the model asked for work that never
      // happened, and the turn continues without it — exactly the situation where
      // a silent recovery reads as a successful build.
      console.warn(
        `[Router:stream] malformed tool_use input at step ${options.stepNumber}: `
        + `repaired=[${repaired.join(",")}] dropped=[${dropped.join(",")}]`,
      );
    }
    return { ...overrides, messages };
  };
}

/**
 * Post-paid COGS metering for a completed router call. Opt-in: only fires when the
 * caller passed a `meter` ({ userId, supabase, action }) in options. Debits the
 * ACTUAL winning model's usage (not the first-attempted), keyed by the registry
 * key so LLM_PRICES resolves correctly. Never throws — a metering failure must not
 * break the LLM response. Awaited so the write completes before a serverless
 * function can freeze.
 */
async function meterRouterUsage(meter, modelKey, usage, providerMetadata) {
  // `publicSource` is a scope with no user: pre-signup onboarding and the free
  // tools. recordLLMUsage sends those to public_spend instead of debiting, so
  // the old `!meter?.userId` bail would have dropped exactly the spend we added
  // that table to see.
  if (!meter?.userId && !meter?.publicSource) return;
  try {
    // When the provider priced the call itself, bill THAT rather than our own
    // token math. Only OpenRouter does; everything else falls back to LLM_PRICES.
    const reportedCostUsd = costFromProviderMetadata(providerMetadata);
    await recordLLMUsage({
      meter,
      model: modelKey,
      usage: reportedCostUsd ? { ...usage, reportedCostUsd } : usage,
    });
  } catch (e) {
    console.error("[Router] usage metering failed:", e?.message);
  }
}

/**
 * Say so when a call bills nobody.
 *
 * Metering is opt-in, so the failure mode of forgetting a meter is SILENT: the
 * call succeeds, the user is charged nothing, and we eat the COGS. That has now
 * happened repeatedly. This makes it audible at runtime; the meter-coverage test
 * is what makes it fail in CI. Genuinely userless work (cron, system jobs) is
 * expected to be unmetered — those callers pass `unmetered` to say so on purpose.
 */
function warnIfUnmetered(meter, tier, unmetered) {
  // A public scope IS metered — to public_spend rather than to a balance — so it
  // must not trip this warning, or every /start visit logs a false alarm.
  if (meter?.userId || meter?.publicSource || unmetered) return;
  console.warn(
    `[Router] UNMETERED ${tier} call — no explicit meter and no request-scoped meter in `
      + `AsyncLocalStorage, so this LLM cost is not billed to anyone. Pass meterForLLM(ctx, "<action>"), `
      + `wrap the entry point in runWithUsageMeter, or pass unmetered:"<reason>" if that is intended.`,
  );
}

// ── Helpers ──────────────────────────────────────────────────────────

/** Check if an error is worth retrying on a different model.
 *
 * Looks at status codes on the error itself AND on `err.lastError` because
 * the Vercel AI SDK wraps upstream errors in `AI_RetryError` after exhausting
 * its internal retries — the real provider statusCode (e.g. Anthropic's 529)
 * lives one level deep. The wrapper's own `.message` is "Failed after 3
 * attempts. Last error: Overloaded" — capitalized "Overloaded", so the
 * substring check has to be case-insensitive.
 */
function isRetryable(err) {
  if (!err) return false;
  const codes = new Set();
  if (err.statusCode != null) codes.add(err.statusCode);
  if (err.status != null) codes.add(err.status);
  if (err.lastError?.statusCode != null) codes.add(err.lastError.statusCode);
  if (err.lastError?.status != null) codes.add(err.lastError.status);
  if (err.cause?.statusCode != null) codes.add(err.cause.statusCode);

  // 529 = Anthropic "Overloaded" (load-shed). Other 5xx + 429/402 follow
  // standard semantics. We do NOT retry 4xx beyond 429/402 — those are
  // request errors that would fail on every model identically.
  for (const c of codes) {
    if (c === 429 || c === 402 || c === 500 || c === 502 || c === 503 || c === 504 || c === 529) return true;
  }

  const msg = ((err.message || "") + " " + (err.lastError?.message || "")).toLowerCase();
  return (
    msg.includes("credit balance")
    || msg.includes("rate limit")
    || msg.includes("overloaded")
    || msg.includes("quota")
    || msg.includes("service unavailable")
    || msg.includes("upstream connect error")
  );
}

/**
 * Is this error about THIS MODEL being gone, rather than the request being bad?
 *
 * isRetryable's "4xx would fail on every model identically" rule holds for a
 * malformed request, but NOT for a retired model: a 404 on model A says nothing
 * about model B, and aborting the chain there defeats the entire point of having
 * one. Caught live — Google retired gemini-2.5-pro ("no longer available to new
 * users"), the router threw on the first entry, and gemini-2.5-flash (which
 * works fine) was never tried. The whole video review died on a healthy chain.
 */
export function isModelUnavailable(err) {
  if (!err) return false;
  const codes = [err.statusCode, err.status, err.lastError?.statusCode, err.lastError?.status, err.cause?.statusCode];
  if (codes.includes(404)) return true;
  const msg = ((err.message || "") + " " + (err.lastError?.message || "")).toLowerCase();
  return (
    msg.includes("no longer available")
    || msg.includes("not available")
    || msg.includes("is not found")
    || msg.includes("model not found")
    || msg.includes("was not found")
    || msg.includes("is deprecated")
    || msg.includes("has been deprecated")
  );
}

/**
 * Did this model produce a shape the schema rejected?
 *
 * isRetryable's "a 4xx would fail on every model identically" rule is right about malformed
 * requests and wrong about this. A schema miss is MODEL BEHAVIOR — this model wrote too much, or
 * put prose in an enum field, or wrapped the object one level too deep. Another model, asked the
 * same thing, routinely gets it right. Treating it as fatal aborted the chain on its first entry
 * and never tried the rest, which is the exact failure isModelUnavailable was written for.
 *
 * Caught live on the pre-launch landing-page check: Sonnet returned three complete, correct
 * findings whose sentences ran past a `.max(200)`, and the owner was told "Blot opened your
 * landing page but couldn't finish reading it" while gpt-5.2 sat unused behind it.
 */
export function isSchemaMiss(err) {
  if (!err) return false;
  const msg = ((err.message || "") + " " + (err.lastError?.message || "")).toLowerCase();
  return (
    err.name === "AI_NoObjectGeneratedError"
    || err.name === "AI_TypeValidationError"
    || msg.includes("did not match schema")
    || msg.includes("no object generated")
    || msg.includes("response did not match")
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
 *
 * ⚠️ `preferredModel` EXISTS BECAUSE A CHAIN'S HEAD IS NOT RIGHT FOR EVERY JOB,
 * and the `fast` chain leads with a REASONING model (o4-mini). A caller that
 * sets a small `maxOutputTokens` on this tier gets an empty string back and pays
 * for it: measured on the identify route, o4-mini spent 64/64 output tokens on
 * reasoning at a 120 cap and 576/576 at a 600 cap, returning `finishReason:
 * "length"` and no text both times. Raising the cap does not fix it, it only
 * costs more.
 *
 * So a short, bounded, latency-sensitive generation should name a non-reasoning
 * model. The rest of the chain still backs it up.
 *
 * Same parameter and same semantics as streamTextWithFallback, which has had it
 * all along — the asymmetry was the trap.
 *
 * @param {"fast"|"vision"|"premium"|"chat"} tier — which fallback chain to use
 * @param {object} options — same options as Vercel AI SDK generateText (minus model)
 * @param {string} [preferredModel] — a MODELS key to try FIRST, before the chain
 * @returns {Promise<object>} generateText result from the first model that succeeds
 */
export async function generateTextWithFallback(tier, options, preferredModel) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  // `meter` is a router concern, not an AI SDK option — strip before the call.
  // Explicit meter wins; otherwise fall back to the request-scoped ALS meter.
  const { meter: explicitMeter, unmetered, ...sdkOptions } = options;
  const meter = explicitMeter ?? getUsageMeter();
  warnIfUnmetered(meter, tier, unmetered);
  let lastError;

  // Preferred first (when it names a real model), then the chain in its own
  // order, skipping the duplicate. Identical construction to the stream variant.
  const attemptOrder = [];
  if (preferredModel && MODELS[preferredModel]) attemptOrder.push(preferredModel);
  for (const key of chain) if (key !== preferredModel) attemptOrder.push(key);

  for (const key of attemptOrder) {
    const config = MODELS[key];
    if (!config) {
      console.warn(`[Router] Unknown model key: ${key}, skipping`);
      continue;
    }

    try {
      // console.log(`[Router] generateText → ${key} (${config.label})`);
      const result = await generateText({ ...sdkOptions, model: config.model });
      // `totalUsage`, NOT `usage`: the AI SDK documents `usage` as the token usage
      // of the LAST STEP ONLY. On a tool-calling call that is a fraction of what we
      // were charged. No caller here is multi-step today, but the field that is
      // right in both cases is the one to read. Falls back for a provider or a
      // future SDK shape that omits it.
      await meterRouterUsage(meter, key, result.totalUsage ?? result.usage, result.providerMetadata);
      return result;
    } catch (err) {
      lastError = err;
      // A retired/unknown model is this entry's problem, not the request's —
      // advance the chain instead of aborting it.
      if (isModelUnavailable(err)) {
        console.warn(`[Router] ${key} unavailable: ${err.message}. Trying next...`);
        continue;
      }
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
/**
 * ⚠️ `preferredModel` CLOSES AN ASYMMETRY THAT COST REAL MONEY AND SECONDS.
 * generateText and streamText have taken this parameter all along; the object
 * variant did not, so a caller doing STRUCTURED work had no way off the head of
 * the chain. The `fast` chain leads with o4-mini, which REASONS — right for a
 * judgment call, pure waste for labelling sixty ads with an angle each, where
 * the reasoning tokens are billed and thrown away. Same trap the doc on
 * generateTextWithFallback describes, one function down.
 *
 * Same construction as the other two: preferred first when it names a real
 * model, then the chain in its own order, skipping the duplicate.
 *
 * @param {"fast"|"vision"|"premium"|"chat"} tier
 * @param {object} options — generateObject options (minus model)
 * @param {string} [preferredModel] — a MODELS key to try FIRST
 */
export async function generateObjectWithFallback(tier, options, preferredModel) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  // AI SDK v6 experimental_repairText: invoked when the model returns text
  // that fails JSON parsing (trailing prose, missing brace, code-fence wrap,
  // etc.). The repair function returns a corrected string for one more
  // parse attempt before AI SDK throws NoObjectGeneratedError. Catches the
  // "almost-valid JSON" class of failures without a full retry round-trip.
  // Only used when the caller didn't already pass their own.
  // `providerOptionsFor(modelKey)` lets the caller pick provider options PER candidate model
  // (e.g. dialect-aware thinking: Sonnet's enabled+budget vs Opus's adaptive+effort). It wins
  // over a static `providerOptions`; a null return means "no provider options for this model".
  // `meter` is a router concern, not an AI SDK option — strip before the call.
  // Explicit meter wins; otherwise fall back to the request-scoped ALS meter.
  // `native`: ask Claude models through Anthropic's native structured output (nativeJson.js), so the
  // shape cannot come back wrong; other models in the chain are asked as before.
  const { providerOptionsFor, meter: explicitMeter, unmetered, native = false, ...staticOptions } = options;
  const meter = explicitMeter ?? getUsageMeter();
  warnIfUnmetered(meter, tier, unmetered);
  const enrichedOptions = {
    experimental_repairText: defaultRepairText,
    ...staticOptions,
  };

  const attemptOrder = [];
  if (preferredModel && MODELS[preferredModel]) attemptOrder.push(preferredModel);
  for (const key of chain) if (key !== preferredModel) attemptOrder.push(key);

  let lastError;
  for (const key of attemptOrder) {
    const config = MODELS[key];
    if (!config) continue;
    const picked = providerOptionsFor
      ? { ...enrichedOptions, providerOptions: providerOptionsFor(key) || undefined }
      : enrichedOptions;
    const callOptions = native && config.provider === "Anthropic"
      ? { ...picked, schema: nativeObjectSchema(picked.schema), providerOptions: withNativeOutput(picked.providerOptions) }
      : picked;
    try {
      const result = await generateObject({ ...callOptions, model: config.model });
      await meterRouterUsage(meter, key, result.usage, result.providerMetadata);
      return result;
    } catch (err) {
      lastError = err;
      // Retired/unknown model: advance the chain rather than aborting it.
      if (isModelUnavailable(err)) {
        console.warn(`[Router] ${key} unavailable: ${err.message}. Trying next...`);
        continue;
      }
      // Same reasoning for a shape this model got wrong: the next one is a real second opinion,
      // not a repeat of the same doomed request. See isSchemaMiss.
      if (isSchemaMiss(err)) {
        console.warn(`[Router] ${key} returned a shape the schema rejected: ${err.message}. Trying next...`);
        // The model wrote a whole answer before the schema refused it, and the provider bills
        // for it. The AI SDK hands that usage back on the error; dropping it undercharged
        // every fallback by the failed attempt.
        if (err.usage) await meterRouterUsage(meter, key, err.usage, null);
        continue;
      }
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
  // ⚠️ AN ANSWER WRAPPED IN ONE EXTRA KEY. Opus sometimes returns {"json": {...}}: every field right,
  // one level too deep, so the whole object failed validation and the chain fell to the next model.
  // Creative test set 2026-10-01: 3 of 13 ad-idea calls, every time on a valid answer.
  try {
    const parsed = JSON.parse(t);
    const keys = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? Object.keys(parsed) : [];
    if (keys.length === 1 && ["json", "output", "result", "response"].includes(keys[0]) && parsed[keys[0]] && typeof parsed[keys[0]] === "object") {
      return JSON.stringify(parsed[keys[0]]);
    }
  } catch { /* not JSON yet: the caller's parse reports it */ }
  return t;
}

export const __test = { defaultRepairText };

// ── Streaming with fallback + reasoning ──────────────────────────────

/**
 * Merge provider options. Caller-supplied options override config defaults
 * when tools are in play, and vice-versa when there are no tools (config
 * defaults like Anthropic thinking config win).
 *
 * ⚠️ The spread is at the provider-NAMESPACE level, not per key: `{...{anthropic:A},
 * ...{anthropic:B}}` is `{anthropic:B}` wholesale, not a deep merge. So a caller
 * that names `anthropic` on a tool turn replaces the registry's entire anthropic
 * block. That is why `providerOptionsFor` (below) has to hand back a COMPLETE
 * per-model block rather than a patch.
 */
function mergeProviderOptions(config, options) {
  const hasTools = options.tools && Object.keys(options.tools).length > 0;
  return hasTools
    ? { ...config.providerOptions, ...options.providerOptions }
    : { ...options.providerOptions, ...config.providerOptions };
}

/**
 * streamText with automatic fallback across the model chain when the active
 * model returns a retryable error (529 Overloaded, 429 rate-limit, 503, 500,
 * credit/quota messages) BEFORE any tokens have been yielded.
 *
 * Once the stream commits to a model (any non-error event yielded, or a
 * non-retryable error fired), we stop swapping — switching mid-stream would
 * either drop partial output or contradict tool calls already in flight.
 *
 * Implementation note: AI SDK's `streamText` defers the actual HTTP call
 * until iteration begins. The Anthropic 529 surfaces as an `error`-type
 * event in `fullStream` (after the SDK's own internal retry loop exhausts).
 * We catch those pre-commit error events, skip them silently, and start a
 * fresh `streamText` against the next model in the chain. The caller iterates
 * one wrapped `fullStream` and never sees the swap.
 *
 * Returns { result, config, modelKey } where:
 *   - result.fullStream — the wrapped async iterable
 *   - result.usage      — Promise that resolves to the WINNING candidate's
 *                          LAST-STEP usage (set after commit; rejects if all fail)
 *   - result.totalUsage — Promise for the winner's usage summed across ALL steps.
 *                          THIS is what a multi-step (tool-calling) turn costs;
 *                          `usage` undercounts it by roughly the step count.
 *   - config / modelKey — the FIRST-attempted model. After commit, the
 *                          actual winner is in `result.activeModelKey`
 *                          (set lazily once iteration commits).
 *
 * Caller pattern unchanged: `for await (const part of result.fullStream)`
 * + `await result.usage`.
 *
 * @param {"chat"|"fast"|"vision"|"premium"} tier
 * @param {object} options — same options as Vercel AI SDK streamText (minus model + providerOptions)
 * @param {function} [options.providerOptionsFor] — `(modelKey) => providerOptions | null`,
 *   resolved PER CANDIDATE. Use this instead of a static `providerOptions` whenever the
 *   right value depends on which model actually serves the turn — the attempt order is not
 *   knowable here (a `preferredModel` can jump the chain, and a fallback can move us to a
 *   different provider mid-attempt), so a fixed block is wrong by construction. A `null`
 *   return means "nothing to say about this model", leaving its registry defaults alone.
 * @param {string} [preferredModel] — optional model key to try first
 */
export function streamTextWithFallback(tier, options, preferredModel) {
  const chain = CHAINS[tier];
  if (!chain?.length) throw new Error(`[Router] Unknown tier: ${tier}`);

  // `meter` is a router concern, not an AI SDK option — strip before the call.
  // The main chat path does NOT pass a meter (runBlot debits it separately, so
  // metering here too would double-charge); this hook covers any other streaming
  // caller that opts in. `providerOptionsFor` is likewise ours, not the SDK's.
  const { meter, providerOptionsFor, ...streamOptions } = options;
  options = streamOptions;

  // Build the attempt order: preferred (if specified + valid) first, then
  // every other chain entry in original order. Skip duplicates.
  const seen = new Set();
  const attemptOrder = [];
  if (preferredModel && MODELS[preferredModel]) {
    attemptOrder.push(preferredModel);
    seen.add(preferredModel);
  }
  for (const key of chain) {
    if (!seen.has(key) && MODELS[key]) {
      attemptOrder.push(key);
      seen.add(key);
    }
  }

  const firstKey = attemptOrder[0];
  const firstConfig = MODELS[firstKey];

  console.log(`[Router:stream] streamTextWithFallback called: tier=${tier}, attemptOrder=${attemptOrder.join(",")}, preferred=${preferredModel || "(none)"}`);

  // Promise the caller awaits via `result.usage`. We resolve it from the
  // committed candidate's own usage Promise the moment we commit. If every
  // model in the chain fails before commit, we reject with the last error
  // so callers can surface the underlying provider message.
  let resolveUsage, rejectUsage;
  const usagePromise = new Promise((res, rej) => { resolveUsage = res; rejectUsage = rej; });

  // The same, summed across every step of a tool-calling turn. Kept as its own
  // promise rather than derived, because the SDK exposes it as a separate
  // accessor that only resolves once the stream is fully consumed.
  let resolveTotalUsage, rejectTotalUsage;
  const totalUsagePromise = new Promise((res, rej) => { resolveTotalUsage = res; rejectTotalUsage = rej; });
  // Nothing is required to await totalUsage (the opt-in meter below prefers it,
  // but a caller reading only `usage` is legitimate). Without a handler its
  // rejection on a dead chain becomes a process-level unhandledRejection.
  totalUsagePromise.catch(() => {});

  // Tracks which model actually served the stream (set on commit). Surfaced
  // for logging / analytics; today's callers don't read it.
  const winner = { key: null, config: null, providerMetadata: null };

  async function* wrappedFullStream() {
    let lastErr = null;
    for (const key of attemptOrder) {
      const config = MODELS[key];
      // Per-candidate provider options are applied LAST, over the merge, and only
      // for the namespaces they name. Two traps here, both silent:
      //
      // 1. Not a replacement. generateObjectWithFallback's version of this hook
      //    assigns `providerOptionsFor(key) || undefined` outright, which is safe
      //    there because that path has one namespace in play. Here it is not:
      //    discarding the other namespaces would take `openrouter.usage.include`
      //    with it, and that flag is the ONLY source of real OpenRouter cost
      //    (costFromProviderMetadata in lib/billing/usage.js). Losing it reprices
      //    every OpenRouter fallback onto our own estimate table, with no error.
      // 2. After the merge, not before. mergeProviderOptions flips precedence on
      //    `hasTools`, so folding this in beforehand gets it clobbered by the
      //    registry on any no-tools call (the no-output retry) while working fine
      //    on tool turns. A per-candidate value is by definition more specific than
      //    a registry default, so it wins in both branches.
      const perCandidate = providerOptionsFor?.(key);
      const merged = mergeProviderOptions(config, options);
      const candidate = streamText({
        ...options,
        model: config.model,
        providerOptions: perCandidate ? { ...merged, ...perCandidate } : merged,
        // Last seam before the provider. One tool call the SDK could not parse
        // into an object 400s the ENTIRE request, every step, for the rest of the
        // turn — so the invariant is enforced here rather than at any of the
        // places a message can come from. See sanitizeToolCalls.js.
        prepareStep: withToolCallSanitizer(options.prepareStep),
      });

      // Pre-attach no-op rejection handlers to every Promise the AI SDK
      // exposes on its result. When the stream errors, ALL of these reject
      // with AI_NoOutputGeneratedError — and any one without a consumer
      // becomes a process-level unhandledRejection. The winning candidate's
      // usage gets re-adopted via resolveUsage(candidate.usage), which is
      // safe even after we attached a .catch() here (Promises can have
      // multiple handlers).
      const observedAccessors = [
        "usage", "totalUsage", "finishReason", "toolCalls", "toolResults",
        "text", "reasoningText", "reasoningDetails",
        "response", "providerMetadata", "sources", "files",
        "request", "warnings", "steps",
      ];
      for (const accessor of observedAccessors) {
        try {
          const maybeThenable = candidate[accessor];
          if (maybeThenable && typeof maybeThenable.then === "function") {
            maybeThenable.catch(() => {});
          }
        } catch (_) {
          // Some accessors may throw if accessed before the stream initializes.
          // Ignore — we'll re-attach if the caller actually needs them.
        }
      }

      let yielded = false;
      let triedNext = false;
      let partsSeenBeforeError = [];
      // ⚠️ "START" IS NOT OUTPUT (2026-10-26). The SDK emits it before the HTTP call returns, and it
      // used to commit the stream: a model that 404'd right after it could never be swapped, and the
      // turn came back blank. Held until real output, then passed on; dropped if this model fails.
      const held = [];
      try {
        for await (const part of candidate.fullStream) {
          if (!yielded && (part.type === "start" || part.type === "start-step")) {
            partsSeenBeforeError.push(part.type);
            held.push(part);
            continue;
          }
          // DIAGNOSTIC: log every part type until we either commit or fail.
          // Lets us prove which event carries the 529 (and whether anything
          // else flows ahead of it that would prematurely set yielded=true).
          if (!yielded && partsSeenBeforeError.length < 10) {
            partsSeenBeforeError.push(part.type);
          }
          if (part.type === "error") {
            const err = part.error;
            const errMsg = err?.message || (typeof err === "string" ? err : JSON.stringify(err));
            // A model that is gone (a 404) says nothing about the next one (isModelUnavailable).
            const retryable = isRetryable(err) || isModelUnavailable(err);
            console.warn(`[Router:stream] ${key} got error event: msg="${errMsg}" yielded=${yielded} isRetryable=${retryable} parts_before=${JSON.stringify(partsSeenBeforeError)} err_keys=${Object.keys(err || {}).join(",")} statusCode=${err?.statusCode} lastError.statusCode=${err?.lastError?.statusCode}`);
            // Pre-commit retryable error → silently swap to next model. The
            // caller never sees this error event; the next candidate is
            // either fine or we eventually run out of chain.
            if (!yielded && retryable) {
              lastErr = err;
              console.warn(`[Router:stream] ${key} pre-token error: ${errMsg}. Trying next model in chain...`);
              triedNext = true;
              break;
            }
            // Either committed already, or non-retryable: pass through.
            if (!yielded) {
              winner.key = key;
              winner.config = config;
              winner.providerMetadata = candidate.providerMetadata;
              resolveUsage(candidate.usage);
              resolveTotalUsage(candidate.totalUsage ?? candidate.usage);
              yielded = true;
              yield* held;
            }
            yield part;
            continue;
          }
          // Any non-error event commits us to this model.
          if (!yielded) {
            winner.key = key;
            winner.config = config;
            winner.providerMetadata = candidate.providerMetadata;
            resolveUsage(candidate.usage);
            resolveTotalUsage(candidate.totalUsage ?? candidate.usage);
            yielded = true;
            yield* held;
            if (key !== firstKey) {
              console.log(`[Router:stream] committed to fallback model ${key} after ${firstKey} failed`);
            }
          }
          yield part;
        }
        if (yielded) return;          // stream completed normally
        if (triedNext) continue;      // pre-commit error, try next model
        // Stream ended without yielding anything AND without an error — try next.
        console.warn(`[Router:stream] ${key} produced no events; trying next model in chain...`);
      } catch (err) {
        // Iteration threw (AI SDK rethrew a retry error instead of emitting
        // it as a stream event). Same logic as the in-stream error case.
        const errMsg = err?.message || String(err);
        const retryable = isRetryable(err) || isModelUnavailable(err);
        console.warn(`[Router:stream] ${key} caught throw: msg="${errMsg}" yielded=${yielded} isRetryable=${retryable} parts_before=${JSON.stringify(partsSeenBeforeError)} err_keys=${Object.keys(err || {}).join(",")} statusCode=${err?.statusCode} lastError.statusCode=${err?.lastError?.statusCode}`);
        if (!yielded && retryable) {
          lastErr = err;
          console.warn(`[Router:stream] ${key} threw pre-token: ${errMsg}. Trying next model in chain...`);
          continue;
        }
        // Committed or non-retryable — propagate.
        if (!yielded) { rejectUsage(err); rejectTotalUsage(err); }
        throw err;
      }
    }
    // Exhausted the chain without committing.
    const finalErr = lastErr || new Error("[Router:stream] all models in chain failed before yielding any output");
    rejectUsage(finalErr);
    rejectTotalUsage(finalErr);
    throw finalErr;
  }

  // Opt-in COGS metering. `winner.key` is set at commit (before usage resolves),
  // so it's populated by the time this fires. Detached from the caller's await.
  if (meter?.userId) {
    // totalUsage, not usage — see the note on generateTextWithFallback. A streamed
    // tool-calling turn billed off the last step alone undercharges by roughly the
    // number of steps it took.
    totalUsagePromise
      .then((usage) => meterRouterUsage(meter, winner.key, usage, winner.providerMetadata))
      .catch(() => {});
  }

  const wrappedResult = {
    fullStream: wrappedFullStream(),
    get usage() { return usagePromise; },
    get totalUsage() { return totalUsagePromise; },
    get activeModelKey() { return winner.key; },
    // The committed model's provider metadata. Carries OpenRouter's reported
    // dollar cost, which the caller prefers over our token math when present.
    get providerMetadata() { return winner.providerMetadata; },
    get activeModelConfig() { return winner.config; },
  };

  return { result: wrappedResult, config: firstConfig, modelKey: firstKey };
}
