/**
 * Per-user daily rate limiting
 * In-memory tracking that resets at midnight UTC
 */

// Default daily limits
const DAILY_LIMITS = {
  CHAT_TOKENS: 100000, // 100k tokens/day per user
  LEAD_SEARCHES: 100,
  FAL_GENERATIONS: 20,
};

// Elevated limits by user email
const ELEVATED_LIMITS = {
  "garwing@blot.dev": {
    CHAT_TOKENS: 200000, // 200k tokens/day
  },
};

// Per-user usage tracking: { [userEmail]: { chat_tokens, lead_searches, fal_generations, date } }
const userUsage = new Map();

// Platform-wide fallback (for calls without userEmail)
let platformUsage = {
  chat_tokens: 0,
  lead_searches: 0,
  fal_generations: 0,
  date: new Date().toISOString().split("T")[0],
};

/**
 * Get or create usage record for a user (or platform-wide fallback).
 */
function getUsageRecord(userEmail) {
  const today = new Date().toISOString().split("T")[0];

  if (!userEmail) {
    if (platformUsage.date !== today) {
      platformUsage = { chat_tokens: 0, lead_searches: 0, fal_generations: 0, date: today };
    }
    return platformUsage;
  }

  let record = userUsage.get(userEmail);
  if (!record || record.date !== today) {
    record = { chat_tokens: 0, lead_searches: 0, fal_generations: 0, date: today };
    userUsage.set(userEmail, record);
  }
  return record;
}

/**
 * Get the limit for a user + limit type.
 */
function getLimitForUser(limitType, userEmail) {
  const key = limitType.toUpperCase();
  if (userEmail && ELEVATED_LIMITS[userEmail]?.[key] != null) {
    return ELEVATED_LIMITS[userEmail][key];
  }
  return DAILY_LIMITS[key] || 0;
}

/**
 * Check if user has exceeded daily limit.
 * @param {'chat_tokens' | 'lead_searches' | 'fal_generations'} limitType
 * @param {string} [userEmail] - User email for per-user limits
 * @returns {{ allowed: boolean, current: number, limit: number, remaining: number }}
 */
export function checkDailyLimit(limitType, userEmail) {
  const record = getUsageRecord(userEmail);
  const current = record[limitType] || 0;
  const limit = getLimitForUser(limitType, userEmail);
  const remaining = Math.max(0, limit - current);

  return { allowed: current < limit, current, limit, remaining };
}

/**
 * Increment usage counter.
 * @param {'chat_tokens' | 'lead_searches' | 'fal_generations'} limitType
 * @param {number} amount
 * @param {string} [userEmail]
 */
export function incrementUsage(limitType, amount = 1, userEmail) {
  const record = getUsageRecord(userEmail);
  record[limitType] = (record[limitType] || 0) + amount;
  const limit = getLimitForUser(limitType, userEmail);
  console.log(`[RateLimit] ${userEmail || "platform"} ${limitType}: ${record[limitType]}/${limit}`);
}

/**
 * Get current usage stats (for debugging/monitoring).
 * @param {string} [userEmail]
 */
export function getUsageStats(userEmail) {
  const record = getUsageRecord(userEmail);
  const chatLimit = getLimitForUser("CHAT_TOKENS", userEmail);
  const leadLimit = getLimitForUser("LEAD_SEARCHES", userEmail);
  const falLimit = getLimitForUser("FAL_GENERATIONS", userEmail);

  return {
    date: record.date,
    userEmail: userEmail || "platform",
    chat_tokens: { used: record.chat_tokens, limit: chatLimit, remaining: Math.max(0, chatLimit - record.chat_tokens) },
    lead_searches: { used: record.lead_searches, limit: leadLimit, remaining: Math.max(0, leadLimit - record.lead_searches) },
    fal_generations: { used: record.fal_generations, limit: falLimit, remaining: Math.max(0, falLimit - record.fal_generations) },
  };
}
