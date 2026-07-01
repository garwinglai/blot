/**
 * Rate limiting — platform-wide abuse counters.
 *
 * In-memory daily counters for lead searches and FAL generations. This is
 * generic abuse protection, NOT billing. Per-user metering (credits/usage)
 * lives in its own system.
 */

// ── Platform-wide limits ────────────────────────────────────────────

const DAILY_LIMITS = {
  CHAT_TOKENS: 100000, // 100k tokens/day total for Claude (monitoring only)
  LEAD_SEARCHES: 100,
  FAL_GENERATIONS: 20,
};

let usage = {
  chat_tokens: 0,
  lead_searches: 0,
  fal_generations: 0,
  date: new Date().toISOString().split("T")[0],
};

function resetIfNewDay() {
  const today = new Date().toISOString().split("T")[0];
  if (usage.date !== today) {
    usage = { chat_tokens: 0, lead_searches: 0, fal_generations: 0, date: today };
    console.log(`[RateLimit] Daily counters reset for ${today}`);
  }
}

/** Platform-wide check (for lead searches, FAL generations) */
export function checkDailyLimit(limitType) {
  resetIfNewDay();
  const current = usage[limitType] || 0;
  const limit = DAILY_LIMITS[limitType.toUpperCase()] || 0;
  return { allowed: current < limit, current, limit, remaining: Math.max(0, limit - current) };
}

/** Platform-wide increment (monitoring counter) */
export function incrementUsage(limitType, amount = 1) {
  resetIfNewDay();
  usage[limitType] = (usage[limitType] || 0) + amount;
  console.log(`[RateLimit] ${limitType}: ${usage[limitType]}/${DAILY_LIMITS[limitType.toUpperCase()]}`);
}

/** Platform-wide stats (debugging/monitoring) */
export function getUsageStats() {
  resetIfNewDay();
  return {
    date: usage.date,
    chat_tokens: { used: usage.chat_tokens, limit: DAILY_LIMITS.CHAT_TOKENS, remaining: Math.max(0, DAILY_LIMITS.CHAT_TOKENS - usage.chat_tokens) },
    lead_searches: { used: usage.lead_searches, limit: DAILY_LIMITS.LEAD_SEARCHES, remaining: Math.max(0, DAILY_LIMITS.LEAD_SEARCHES - usage.lead_searches) },
    fal_generations: { used: usage.fal_generations, limit: DAILY_LIMITS.FAL_GENERATIONS, remaining: Math.max(0, DAILY_LIMITS.FAL_GENERATIONS - usage.fal_generations) },
  };
}
