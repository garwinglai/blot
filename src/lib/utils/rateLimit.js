/**
 * Rate limiting — platform-wide (legacy) + per-user daily token caps.
 *
 * Platform-wide: in-memory counters for lead searches and FAL generations.
 * Per-user: DB-backed daily token tracking via the daily_usage table.
 */

import { getDailyTokenCap } from "@/data/plans";

// ── Platform-wide limits (legacy, kept for non-token resources) ─────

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

// ── Per-user daily token caps (DB-backed) ───────────────────────────

/**
 * Determine the effective plan for a user (handles trial logic).
 */
function getEffectivePlan(profile) {
  const { subscription_status, subscription_plan, trial_plan, trial_ends_at } = profile;

  if (subscription_status === "trialing" && trial_plan && trial_ends_at) {
    const trialEnd = new Date(trial_ends_at);
    if (trialEnd > new Date()) return trial_plan;
  }

  return subscription_plan || "free_trial_week";
}

/**
 * Check if a user has exceeded their daily token cap.
 * @param {string} userId
 * @param {object} supabase - Supabase client (server-side)
 * @returns {{ allowed: boolean, used: number, cap: number, remaining: number, plan: string }}
 */
export async function checkUserDailyLimit(userId, supabase) {
  // Fetch user profile for plan info
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("subscription_status, subscription_plan, trial_plan, trial_ends_at")
    .eq("user_id", userId)
    .single();

  const effectivePlan = profile ? getEffectivePlan(profile) : "free_trial_week";
  const cap = getDailyTokenCap(effectivePlan);

  // Get today's usage from DB
  const { data: usageRows } = await supabase.rpc("get_daily_usage", { p_user_id: userId });
  const used = usageRows?.[0]?.token_usage ?? 0;

  return {
    allowed: used < cap,
    used,
    cap,
    remaining: Math.max(0, cap - used),
    plan: effectivePlan,
  };
}

/**
 * Record token usage for a user after an AI call.
 * Writes to daily_usage (for enforcement) and usage_tracking (for analytics).
 * @param {string} userId
 * @param {number} tokens
 * @param {object} supabase
 * @param {object} metadata - { source, model, conversationId }
 * @returns {{ dailyTotal: number, exceeded: boolean, cap: number }}
 */
export async function recordUserUsage(userId, tokens, supabase, metadata = {}) {
  // Atomic increment in daily_usage
  const { data: result } = await supabase.rpc("increment_daily_usage", {
    p_user_id: userId,
    p_tokens: tokens,
  });

  const dailyTotal = result?.[0]?.daily_total ?? tokens;

  // Also write to usage_tracking for analytics (non-blocking — don't crash chat if this fails)
  try {
    const now = new Date();
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    await supabase.from("usage_tracking").insert({
      user_id: userId,
      event_type: "chat_tokens",
      token_usage: tokens,
      source: metadata.source || "unknown",
      source_metadata: { model: metadata.model, conversationId: metadata.conversationId },
      billing_period_start: periodStart.toISOString(),
      billing_period_end: periodEnd.toISOString(),
      subscription_plan: metadata.plan || "free",
    });
  } catch (err) {
    console.error("[Usage] Failed to write usage_tracking:", err.message);
  }

  // Fetch cap to check if exceeded
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("subscription_status, subscription_plan, trial_plan, trial_ends_at")
    .eq("user_id", userId)
    .single();

  const effectivePlan = profile ? getEffectivePlan(profile) : "free_trial_week";
  const cap = getDailyTokenCap(effectivePlan);

  return { dailyTotal, exceeded: dailyTotal >= cap, cap };
}
