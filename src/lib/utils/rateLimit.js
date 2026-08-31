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
  /**
   * Pre-signup onboarding analyses (/api/onboarding/analyze).
   *
   * ⚠️ THE ONLY LIMIT HERE THAT GUARDS A PUBLIC, UNAUTHENTICATED SPEND. Every
   * other counter in this file sits behind a signed-in user; this one is
   * reachable by anyone who can type a URL, and one analysis is up to nine
   * Firecrawl pages, a PageSpeed run and four model calls — call it $0.40 to
   * $1.00 a go. Ten thousand scripted hits is a five-figure bill.
   *
   * ⚠️ IN-MEMORY, SO IT IS PER INSTANCE, NOT GLOBAL. Fluid Compute reuses
   * instances but does not give us one, so the real ceiling is this number times
   * however many are warm. It is a backstop against a runaway, not a budget.
   * The per-IP limit in the route (counted in Postgres, which IS shared) is the
   * load-bearing control; if this one starts tripping, that is the signal to
   * move both counters into the database or put BotID in front.
   */
  ONBOARDING_ANALYSES: 500,

  /**
   * Free-tool analyses (/api/tools/run).
   *
   * ⚠️ THE SECOND PUBLIC, UNAUTHENTICATED SPEND IN THIS FILE, and the one behind
   * a link rather than a form. The landing-page tool is the same cost as an
   * onboarding analysis (two Firecrawl scrapes, a PageSpeed run and a vision
   * call, call it $0.40-$1.00); the ad and campaign tools are cheaper but not
   * free.
   *
   * ⚠️ EMAIL VERIFICATION IS THE REAL CONTROL, NOT THIS. Nothing here spends
   * anything until somebody has opened a link in an inbox they actually own,
   * which is a far higher bar than a form submit. This number and the per-IP
   * count in freeToolStore are the backstops behind that: this one catches a
   * runaway, the Postgres count is the one that is actually shared across
   * instances.
   *
   * ⚠️ IN-MEMORY, SO PER INSTANCE, NOT GLOBAL — same caveat as the counter above.
   * If this starts tripping, that is the signal to move it into the database.
   */
  FREE_TOOL_RUNS: 300,
};

const ZERO_USAGE = {
  chat_tokens: 0,
  lead_searches: 0,
  fal_generations: 0,
  onboarding_analyses: 0,
  free_tool_runs: 0,
};

let usage = { ...ZERO_USAGE, date: new Date().toISOString().split("T")[0] };

function resetIfNewDay() {
  const today = new Date().toISOString().split("T")[0];
  if (usage.date !== today) {
    // ⚠️ SPREAD A CONSTANT RATHER THAN RE-LISTING THE KEYS. This reset used to be
    // its own object literal, so a counter added to DAILY_LIMITS and to the
    // initial state but forgotten here would never reset — it would climb until
    // the process restarted and then start refusing traffic on a limit nobody
    // had actually reached.
    usage = { ...ZERO_USAGE, date: today };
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
    onboarding_analyses: { used: usage.onboarding_analyses, limit: DAILY_LIMITS.ONBOARDING_ANALYSES, remaining: Math.max(0, DAILY_LIMITS.ONBOARDING_ANALYSES - usage.onboarding_analyses) },
    free_tool_runs: { used: usage.free_tool_runs, limit: DAILY_LIMITS.FREE_TOOL_RUNS, remaining: Math.max(0, DAILY_LIMITS.FREE_TOOL_RUNS - usage.free_tool_runs) },
  };
}
