/**
 * Credit pricing — the single source of truth for what everything costs.
 *
 * Peg: 1 credit = $0.01 of our real AI cost. Every action's credit cost is its
 * provider cost × 100, so expensive models simply deduct more credits. Chat,
 * image, and video all run through the same meter.
 *
 * Changing a price = editing this file. Nothing else hardcodes credit costs.
 */

export const CREDITS_PER_USD = 100; // 1 credit = $0.01 COGS

/** Convert a real dollar cost to credits (always at least 1). */
export const usdToCredits = (usd) => Math.max(1, Math.ceil((usd || 0) * CREDITS_PER_USD));

// ── Plans ────────────────────────────────────────────────────────────

export const PLANS = {
  free: { id: "free", label: "Free", credits: 100, monthlyGrant: 0, priceUsd: 0 },
  light: {
    id: "light",
    label: "Light",
    credits: 1000,
    monthlyGrant: 1000, // re-granted each renewal
    priceUsd: 45,
    stripePriceId: process.env.STRIPE_PRICE_LIGHT,
  },
  pro: {
    id: "pro",
    label: "Pro",
    credits: 3000,
    monthlyGrant: 3000, // re-granted each renewal
    priceUsd: 99,
    stripePriceId: process.env.STRIPE_PRICE_PRO,
  },
};

/** The ordered set of PAID plans, cheapest first. Drives upgrade/downgrade tiering
 *  and the pricing UI so adding a tier is a one-line change here. */
export const PAID_PLAN_IDS = ["light", "pro"];

/** Rank of a paid plan (higher = more credits). -1 for free/unknown. Used to tell
 *  an upgrade from a downgrade without hardcoding the pair. */
export const planRank = (planId) => PAID_PLAN_IDS.indexOf(planId);

/** Resolve a plan config by id (falls back to free for anything unknown). */
export const planById = (planId) => PLANS[planId] || PLANS.free;

/**
 * Map a Stripe price id back to our plan id — the webhook's single source of
 * truth for "which plan is this invoice/subscription for". Returns null when the
 * price matches no configured plan (env not set, or a stale price).
 */
export function planForStripePrice(priceId) {
  if (!priceId) return null;
  for (const id of PAID_PLAN_IDS) {
    if (PLANS[id].stripePriceId && PLANS[id].stripePriceId === priceId) return id;
  }
  return null;
}

/** Credits a brand-new account (and waitlist members) receive to try Blot. */
export const SIGNUP_GRANT = 100;

/**
 * One-time bonus credits granted to anyone who upgrades to Pro. Lands in the
 * purchased (rollover) pool, so it never expires. A one-time perk on upgrade —
 * not a recurring boost.
 */
export const PRO_SIGNUP_BONUS = 1500;

/**
 * One-time reward for referring a friend, paid to the referrer when that friend
 * subscribes to Pro (their first paid invoice — not during the trial). Lands in
 * the referrer's rollover (purchased) pool, so it never expires.
 */
export const REFERRAL_REWARD = 1000;

/**
 * Pay-as-you-go top-ups — a flexible dollar amount at a flat rate, priced ABOVE
 * the subscription's effective $0.033/credit so subscribing stays the better
 * deal. The $5 minimum keeps Stripe's flat $0.30 per-charge fee from eating the
 * top-up. No fixed Stripe products — the checkout builds the price from the
 * amount, so credits scale with whatever the user pays.
 */
export const TOPUP_PER_CREDIT_USD = 0.05; // 1 credit = 5 cents
export const TOPUP_MIN_USD = 5;
export const TOPUP_MAX_USD = 500; // sanity cap against typos
export const TOPUP_PRESETS_USD = [5, 20, 50]; // quick-pick buttons

/** Credits a given top-up dollar amount buys. */
export const creditsForTopupUsd = (usd) => Math.round((Number(usd) || 0) / TOPUP_PER_CREDIT_USD);

// ── LLM cost (per 1M tokens, USD) ────────────────────────────────────
// Used to cost a chat / LLM turn from its actual token usage, then convert to
// credits. Verified list prices (2026). Thinking/reasoning tokens bill as output.
//
// KEYED BY MODEL-REGISTRY KEY (modelRegistry.js MODELS), NOT the SDK model id —
// every caller (debitLLM, router metering) passes the registry key (e.g.
// "claude-opus"), so the keys here must match those exactly. A previous version
// keyed this by SDK id ("claude-sonnet-4-6"), which silently never matched and
// billed every model at the Sonnet default — most damagingly under-charging Opus.

export const LLM_PRICES = {
  "claude-sonnet": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-opus": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-haiku": { input: 1, output: 5, cacheRead: 0.1 },
  "gpt-5.2": { input: 1.75, output: 14 },
  "o4-mini": { input: 1.1, output: 4.4 },
  "gemini-3.5-flash": { input: 1.5, output: 9 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  // Retired from MODELS (2.5 line shuts down 2026-10-16) but kept priced: an
  // unknown key falls back to DEFAULT_LLM_PRICE (Sonnet, $3/$15), which would
  // silently overcharge any in-flight or replayed usage by up to 10x.
  "gemini-2.5-pro": { input: 1.25, output: 10 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
};
const DEFAULT_LLM_PRICE = LLM_PRICES["claude-sonnet"];

/** Real dollar cost of one LLM call from its token usage. */
export function costUsdForLLM(model, usage = {}) {
  const p = LLM_PRICES[model] || DEFAULT_LLM_PRICE;
  const inTok = usage.inputTokens ?? usage.prompt ?? 0;
  const outTok = (usage.outputTokens ?? usage.completion ?? 0) + (usage.reasoningTokens ?? 0);
  return (inTok * p.input + outTok * p.output) / 1_000_000;
}

/** Credits for one LLM/chat turn. */
export const creditsForLLM = (model, usage) => usdToCredits(costUsdForLLM(model, usage));

// ── Image / video cost (USD per generation) ──────────────────────────
// Keyed by Fal model slug (see src/services/fal/models.js). Verified 2026 prices.

export const GEN_COSTS_USD = {
  // image
  "fal-ai/nano-banana-pro/edit": 0.15,
  "fal-ai/nano-banana-pro": 0.15,
  "fal-ai/nano-banana/edit": 0.04,
  "fal-ai/nano-banana": 0.04,
  "fal-ai/bytedance/seedream/v4/edit": 0.03,
  "fal-ai/flux-pro/kontext/max/multi": 0.08,
  "fal-ai/birefnet": 0.002,
  "fal-ai/clarity-upscaler": 0.03,
  "fal-ai/flux-pro/v1/fill": 0.05,
  "fal-ai/sam2/image": 0.002,
  // video (≈5s reel)
  "bytedance/seedance-2.0/image-to-video": 1.52,
  "fal-ai/kling-video/v3/standard/image-to-video": 0.84,
  "fal-ai/veo3.1/image-to-video": 2.0,
};
const DEFAULT_GEN_COST = 0.05;

/** Real dollar cost of one image/video generation by Fal slug. */
export const costUsdForGeneration = (slug) => GEN_COSTS_USD[slug] ?? DEFAULT_GEN_COST;

/** Credits for one image/video generation. */
export const creditsForGeneration = (slug) => usdToCredits(costUsdForGeneration(slug));
