/**
 * Simple global daily rate limiting for early testing
 * In-memory tracking that resets at midnight UTC
 * Platform-wide limits (not per-user)
 */

// Daily limits for the whole platform during early testing
const DAILY_LIMITS = {
  CHAT_TOKENS: 100000, // 100k tokens/day total for Claude
  LEAD_SEARCHES: 100, // 100 lead searches/day (Exa + Firecrawl)
  FAL_GENERATIONS: 20, // 20 ad generations/day total
};

// In-memory usage tracking
let usage = {
  chat_tokens: 0,
  lead_searches: 0,
  fal_generations: 0,
  date: new Date().toISOString().split("T")[0], // YYYY-MM-DD
};

/**
 * Reset counters if it's a new day
 */
function resetIfNewDay() {
  const today = new Date().toISOString().split("T")[0];
  if (usage.date !== today) {
    usage = {
      chat_tokens: 0,
      lead_searches: 0,
      fal_generations: 0,
      date: today,
    };
    console.log(`[RateLimit] Daily counters reset for ${today}`);
  }
}

/**
 * Check if platform has exceeded daily limit
 * @param {'chat_tokens' | 'lead_searches' | 'fal_generations'} limitType
 * @returns {{ allowed: boolean, current: number, limit: number, remaining: number }}
 */
export function checkDailyLimit(limitType) {
  resetIfNewDay();

  const current = usage[limitType] || 0;
  const limit = DAILY_LIMITS[limitType.toUpperCase()] || 0;
  const remaining = Math.max(0, limit - current);

  return {
    allowed: current < limit,
    current,
    limit,
    remaining,
  };
}

/**
 * Increment global usage counter
 * @param {'chat_tokens' | 'lead_searches' | 'fal_generations'} limitType
 * @param {number} amount - Amount to increment (default 1)
 */
export function incrementUsage(limitType, amount = 1) {
  resetIfNewDay();
  usage[limitType] = (usage[limitType] || 0) + amount;
  console.log(`[RateLimit] ${limitType}: ${usage[limitType]}/${DAILY_LIMITS[limitType.toUpperCase()]}`);
}

/**
 * Get current usage stats (for debugging/monitoring)
 */
export function getUsageStats() {
  resetIfNewDay();
  return {
    date: usage.date,
    chat_tokens: {
      used: usage.chat_tokens,
      limit: DAILY_LIMITS.CHAT_TOKENS,
      remaining: Math.max(0, DAILY_LIMITS.CHAT_TOKENS - usage.chat_tokens),
    },
    lead_searches: {
      used: usage.lead_searches,
      limit: DAILY_LIMITS.LEAD_SEARCHES,
      remaining: Math.max(0, DAILY_LIMITS.LEAD_SEARCHES - usage.lead_searches),
    },
    fal_generations: {
      used: usage.fal_generations,
      limit: DAILY_LIMITS.FAL_GENERATIONS,
      remaining: Math.max(0, DAILY_LIMITS.FAL_GENERATIONS - usage.fal_generations),
    },
  };
}
