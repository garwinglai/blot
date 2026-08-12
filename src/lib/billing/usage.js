/**
 * One reader for AI SDK token usage — the single place that knows the shape.
 *
 * WHY THIS EXISTS: AI SDK v6 renamed the usage fields. v4 exposed
 * `promptTokens` / `completionTokens`; v6 exposes `inputTokens` / `outputTokens`
 * plus `inputTokenDetails` / `outputTokenDetails`. Call sites still reading the
 * v4 names get `undefined`, which silently reads as ZERO usage — the failure is
 * invisible because nothing throws, the turn just bills nothing (or falls through
 * to a character estimate). Every usage read now goes through here so a future
 * SDK rename breaks in ONE file instead of leaking into billing.
 *
 * CACHE ACCOUNTING: `inputTokens` is the TOTAL — the Anthropic provider maps it
 * as `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`.
 * Cached reads cost ~10% of fresh input, so billing the total at the full input
 * rate overcharges heavily on long conversations (where most of the prompt is a
 * cache hit). We split the three buckets apart here so pricing can rate them
 * separately.
 *
 * `measured: false` marks usage we ESTIMATED rather than received from the
 * provider, so a metering audit can tell real numbers from guesses.
 */

const num = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Read any AI SDK usage object (v6, v4, or our own internal `{prompt, completion}`
 * shape) into one flat, cache-aware form.
 *
 * @param {object|null} usage
 * @returns {{
 *   inputTokens: number,      // TOTAL input, cache buckets included
 *   cacheReadTokens: number,  // subset of inputTokens served from cache
 *   cacheWriteTokens: number, // subset of inputTokens written to cache
 *   outputTokens: number,     // includes reasoning/thinking tokens
 *   totalTokens: number,
 *   measured: boolean,
 * }}
 */
export function normalizeUsage(usage) {
  if (!usage || typeof usage !== "object") return emptyUsage();

  const inDetails = usage.inputTokenDetails || {};
  const outDetails = usage.outputTokenDetails || {};

  // v6 `inputTokens` → v4 `promptTokens` → our internal `prompt`.
  let inputTokens = num(usage.inputTokens) || num(usage.promptTokens) || num(usage.prompt);

  // The LAST alternative in each chain is OUR OWN flat output shape, which is what
  // makes this function IDEMPOTENT — and that is a billing requirement, not a
  // nicety. Every debit path normalizes at least twice: chatStreamUnified builds
  // `billable` (normalized), debitLLM normalizes it again, and costUsdForLLM
  // normalizes a third time. Without these, pass two read the cache buckets as 0,
  // the whole prompt reprices as fresh input, and a Blot chat turn — which is
  // ~90% cached prefix by the time the 12-step tool loop has re-sent it — bills
  // at 10x the cache rate. That is exactly what shipped: 380 Claude debits, not
  // one of them carrying a cache_read_tokens figure, while the cache was working
  // fine. NEVER add a field to the return shape without a reader for it here.
  const cacheReadTokens =
    num(inDetails.cacheReadTokens)
    || num(usage.cachedInputTokens)
    || num(usage.cacheRead)
    || num(usage.cacheReadTokens);
  const cacheWriteTokens =
    num(inDetails.cacheWriteTokens) || num(usage.cacheWrite) || num(usage.cacheWriteTokens);

  // Defensive: if a provider ever reports inputTokens EXCLUDING the cache
  // buckets, the split would exceed the total and we'd bill a negative
  // uncached remainder. Treat the buckets as authoritative and widen the total.
  if (inputTokens < cacheReadTokens + cacheWriteTokens) {
    inputTokens = cacheReadTokens + cacheWriteTokens + num(inDetails.noCacheTokens);
  }

  // v6 `outputTokens` already includes reasoning (the Anthropic mapping passes
  // `output_tokens` straight through, and thinking bills as output). Only add
  // `reasoningTokens` when it is NOT already folded in — which is the legacy
  // v4 case, where completion and reasoning were reported separately.
  const outputTokens =
    num(usage.outputTokens)
    || num(usage.completionTokens) + num(usage.reasoningTokens)
    || num(usage.completion);

  const totalTokens = num(usage.totalTokens) || inputTokens + outputTokens;

  return {
    inputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    totalTokens,
    // A provider-reported dollar cost, when we get one. Beats any token math we
    // could do — see costFromProviderMetadata.
    ...(num(usage.reportedCostUsd) > 0 && { reportedCostUsd: usage.reportedCostUsd }),
    measured: usage.measured !== false && (inputTokens > 0 || outputTokens > 0),
  };
}

/**
 * The provider's own dollar figure for a call, if it gave us one.
 *
 * Only OpenRouter does. Anthropic and Google return token counts and nothing
 * else, so for Claude and Gemini there is no number to read and our price table
 * is the only way to cost a call. Where a real figure DOES exist, prefer it: it
 * already accounts for cache discounts, per-request surcharges, and any price
 * change the provider made that our table has not caught up with.
 *
 * Requires `usage: { include: true }` in the OpenRouter provider options.
 */
export function costFromProviderMetadata(providerMetadata) {
  const cost = providerMetadata?.openrouter?.usage?.cost;
  return num(cost) > 0 ? cost : null;
}

/** Zeroed usage — nothing to bill. */
export function emptyUsage() {
  return {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    measured: false,
  };
}

/** Did the provider actually give us numbers? */
export const hasUsage = (u) => !!u && (num(u.inputTokens) > 0 || num(u.outputTokens) > 0);

/**
 * Add two normalized usages (a turn that took a retry stream pays for both).
 *
 * `measured` degrades to false if a side that ACTUALLY CARRIES TOKENS was
 * estimated. An ABSENT operand is not an estimate — it is nothing to add, and
 * counting it as one mislabeled every ordinary turn: the main chat path calls
 * `addUsage(usage, null)` whenever no retry stream ran, which is almost always,
 * so 238 of 380 Claude debits carry `measured: false` on numbers that came
 * straight from the provider. That flag exists so a COGS audit can separate real
 * spend from guesses; pointing it at the wrong rows makes it worse than absent.
 */
export function addUsage(a, b) {
  const x = normalizeUsage(a);
  const y = normalizeUsage(b);
  const present = [x, y].filter((u) => u.inputTokens > 0 || u.outputTokens > 0);
  return {
    inputTokens: x.inputTokens + y.inputTokens,
    cacheReadTokens: x.cacheReadTokens + y.cacheReadTokens,
    cacheWriteTokens: x.cacheWriteTokens + y.cacheWriteTokens,
    outputTokens: x.outputTokens + y.outputTokens,
    totalTokens: x.totalTokens + y.totalTokens,
    measured: present.length > 0 && present.every((u) => u.measured),
  };
}

/**
 * Last-resort estimate when the provider returned no usage at all (stream
 * aborted, error path, or a model that omits it).
 *
 * Deliberately conservative on the input side: `inputChars` should include
 * EVERYTHING the model saw — system prompt, history, tool definitions, and tool
 * results — because tool traffic dominates a Blot turn and leaving it out is the
 * difference between a rough estimate and a systematic undercount.
 *
 * ~3.5 chars/token, not the usual 4: much of what we send is JSON (tool schemas,
 * plan documents, Meta payloads), which tokenizes denser than prose.
 */
export function estimateUsage({ inputChars = 0, outputChars = 0 } = {}) {
  const inputTokens = Math.ceil(Math.max(0, inputChars) / 3.5);
  const outputTokens = Math.ceil(Math.max(0, outputChars) / 3.5);
  return {
    inputTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    measured: false,
  };
}
