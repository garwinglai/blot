/**
 * Prompt-caching kill switch.
 *
 * When on (the default), the system prompt is sent as a cached prefix so the
 * multi-step tool loop (up to 12 model calls per turn) and repeat turns within
 * the 5-minute cache window read tools+system from Anthropic's cache at 0.1x
 * cost instead of paying full price on every step.
 *
 * Behavior-neutral: the model sees byte-identical input either way, so this is
 * a default-on perf lever with a kill switch, not an A/B flag.
 *   PROMPT_CACHE_ENABLED="false" → disable (fall back to a plain system string).
 */
export function isPromptCacheEnabled() {
  return process.env.PROMPT_CACHE_ENABLED !== "false";
}
