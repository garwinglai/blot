/**
 * Credit pricing — the single source of truth for what everything costs.
 *
 * Peg: 1 credit = $0.001 of our real AI cost. Every action's credit cost is its
 * provider cost × 1000, so expensive models simply deduct more credits. Chat,
 * image, and video all run through the same meter.
 *
 * WHY 1000 AND NOT 100: the unit has to be smaller than the cheapest thing we
 * sell, or `Math.max(1, ceil(...))` silently rounds every cheap action UP to the
 * unit. At $0.01/credit a light chat turn costing $0.0021 billed 1 credit — a
 * 376% overcharge — and background removal at $0.002 billed 400% over. Worse,
 * it made cheaper models pointless to the user: switching to a model 23% cheaper
 * still billed 1 credit, so the saving never reached them. At $0.001/credit the
 * same turn bills 3 credits and a real price drop shows up as a real drop.
 *
 * Margin is unaffected either way — credits are DERIVED from actual COGS, so the
 * markup (4.5x Light / 3.3x Pro) is a property of the plan price, not the unit.
 *
 * Changing a price = editing this file. Nothing else hardcodes credit costs.
 */

import { normalizeUsage } from "./usage";

export const CREDITS_PER_USD = 1000; // 1 credit = $0.001 COGS

/** Convert a real dollar cost to credits (always at least 1). */
export const usdToCredits = (usd) => Math.max(1, Math.ceil((usd || 0) * CREDITS_PER_USD));

// ── Plans ────────────────────────────────────────────────────────────

export const PLANS = {
  free: { id: "free", label: "Free", credits: 1000, monthlyGrant: 0, priceUsd: 0 },
  light: {
    id: "light",
    label: "Light",
    credits: 10000,
    monthlyGrant: 10000, // re-granted each renewal
    priceUsd: 45,
    stripePriceId: process.env.STRIPE_PRICE_LIGHT,
  },
  pro: {
    id: "pro",
    label: "Pro",
    credits: 30000,
    monthlyGrant: 30000, // re-granted each renewal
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
export const SIGNUP_GRANT = 1000;

/**
 * One-time bonus credits granted to anyone who upgrades to Pro. Lands in the
 * purchased (rollover) pool, so it never expires. A one-time perk on upgrade —
 * not a recurring boost.
 */
export const PRO_SIGNUP_BONUS = 15000;

/**
 * One-time reward for referring a friend, paid to the referrer when that friend
 * subscribes to Pro (their first paid invoice — not during the trial). Lands in
 * the referrer's rollover (purchased) pool, so it never expires.
 */
export const REFERRAL_REWARD = 10000;

/**
 * One-time reward for leaving an in-app testimonial about Blot. Lands in the
 * rollover (purchased) pool, so it never expires. Granted at ANY rating —
 * conditioning it on a positive review is the line that turns an incentivized
 * review from legal into an FTC problem, so the grant must never read `rating`.
 *
 * Paid once per user, ever (testimonials.user_id is UNIQUE), which caps total
 * exposure at this amount per account.
 */
export const TESTIMONIAL_REWARD = 250;

/**
 * Pay-as-you-go top-ups — a flexible dollar amount at a flat rate, priced ABOVE
 * the subscription's effective $0.0033/credit so subscribing stays the better
 * deal. The $5 minimum keeps Stripe's flat $0.30 per-charge fee from eating the
 * top-up. No fixed Stripe products — the checkout builds the price from the
 * amount, so credits scale with whatever the user pays.
 */
export const TOPUP_PER_CREDIT_USD = 0.005; // 1 credit = half a cent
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
  // Google bills cached input at 10% of standard input on every Gemini 2.5+ model
  // (a 90% discount), and IMPLICIT caching is on by default — we never configure
  // a cache, yet Gemini still reports `cachedContentTokenCount`, which is why we
  // were overcharging here. $0.15 is stated directly on the pricing page for
  // 3.5 Flash; flash-lite applies the same documented 10% to its input price.
  // https://ai.google.dev/gemini-api/docs/pricing
  // NOTE: the per-hour cache STORAGE fee applies to explicit caches only. We
  // create none, so there is nothing to add for it.
  "gemini-3.5-flash": { input: 1.5, output: 9, cacheRead: 0.15 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.025 },
  // Retired from MODELS (2.5 line shuts down 2026-10-16) but kept priced: an
  // unknown key falls back to DEFAULT_LLM_PRICE (Sonnet, $3/$15), which would
  // silently overcharge any in-flight or replayed usage by up to 10x.
  "gemini-2.5-pro": { input: 1.25, output: 10 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
};
const DEFAULT_LLM_PRICE = LLM_PRICES["claude-sonnet"];

/**
 * Anthropic charges a premium to WRITE a prompt-cache entry (1.25x input for the
 * 5-minute TTL) and a deep discount to read one back (the `cacheRead` prices
 * above). Writing is still worth it: one write pays for itself after a single
 * read, and a long conversation reads the same prefix on every turn.
 */
const CACHE_WRITE_MULTIPLIER = 1.25;

/**
 * Real dollar cost of one LLM call from its token usage.
 *
 * Prices the three input buckets separately. `inputTokens` from the SDK is the
 * TOTAL (cache reads and writes included), so the fresh-input portion is what's
 * left after both cache buckets come out. Billing the total at the full input
 * rate is a large overcharge on multi-turn chats, where most of the prompt is a
 * cache hit costing a tenth of fresh input.
 *
 * A model with no `cacheRead` price (OpenAI/Google entries — we have not verified
 * their cached-input rates) rates cache reads at full input price. That is the
 * conservative direction for correctness but it OVERCHARGES the user, so add real
 * cacheRead prices when verified rather than leaving the fallback in place.
 */
export function costUsdForLLM(model, usage = {}) {
  // Prefer the provider's own figure when we have one (OpenRouter reports it;
  // Anthropic and Google do not). It is the real charge, already inclusive of
  // cache discounts and any price change our table has not caught up with —
  // there is nothing to gain by re-deriving it from tokens.
  const reported = normalizeUsage(usage).reportedCostUsd;
  if (reported > 0) return reported;

  let p = LLM_PRICES[model];
  if (!p) {
    // Unknown registry key → Sonnet fallback. Could over- OR undercharge
    // depending on the real model. Log it; the fix is a LLM_PRICES entry.
    console.warn(
      `[creditConfig] UNPRICED LLM model "${model}" — billing at Sonnet default ($${DEFAULT_LLM_PRICE.input}/$${DEFAULT_LLM_PRICE.output} per 1M). Add it to LLM_PRICES.`,
    );
    p = DEFAULT_LLM_PRICE;
  }
  const u = normalizeUsage(usage);
  const cacheReadPrice = p.cacheRead ?? p.input;
  const freshInput = Math.max(0, u.inputTokens - u.cacheReadTokens - u.cacheWriteTokens);

  const inputUsd =
    freshInput * p.input
    + u.cacheReadTokens * cacheReadPrice
    + u.cacheWriteTokens * p.input * CACHE_WRITE_MULTIPLIER;

  return (inputUsd + u.outputTokens * p.output) / 1_000_000;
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
/**
 * Video is billed by LENGTH, not per clip — all three providers price per second
 * (Seedance per token, where token count scales with duration × resolution²).
 * GEN_COSTS_USD above holds the price of the BASELINE clip; this scales it to
 * what was actually requested.
 *
 * Without this, a 10-second reel costs us roughly double a 5-second one and bills
 * exactly the same. The composer offers 5s and 10s, so that gap is reachable in
 * one click, and 1080p (env-switchable via REEL_SEEDANCE_RESOLUTION) doubles
 * Seedance again on top.
 *
 * `baselineSec` is the clip length the GEN_COSTS_USD price was verified at. Veo's
 * shortest option is 6s, so its price is a 6s price, not a 5s one.
 */
export const GEN_COST_SCALING = {
  "bytedance/seedance-2.0/image-to-video": {
    baselineSec: 5,
    resolutionFactor: { "480p": 0.5, "720p": 1, "1080p": 2 },
  },
  "fal-ai/kling-video/v3/standard/image-to-video": { baselineSec: 5 },
  "fal-ai/veo3.1/image-to-video": { baselineSec: 6 },
};

/**
 * Fallback when a slug carries no price. Split by op because one global default
 * is a trap: an env-overridden or newly-tiered VIDEO slug billing the image
 * default would undercharge by ~40x. Guess HIGH for video — an overcharge on an
 * unknown slug is visible and refundable, an undercharge is silent.
 */
const DEFAULT_GEN_COST = 0.05;
const DEFAULT_GEN_COST_BY_OP = { reel: 2.0, video: 2.0 };

/**
 * Real dollar cost of one image/video generation by Fal slug.
 *
 * An unpriced slug falls back to DEFAULT_GEN_COST, but that is a silent
 * mispricing trap: a `*_MODEL_*` env override or a bumped model tier (e.g.
 * IMAGE_NANOBANANA_TIER=2 → "fal-ai/nano-banana-2/edit") produces a slug that
 * isn't a key here, so a $2.00 Veo clip would bill the $0.05 default — a ~40x
 * undercharge. We log LOUDLY rather than throw: throwing would block the user's
 * generation, so we ship the generation and surface the pricing gap to us. Fix
 * = add the slug to GEN_COSTS_USD.
 */
export const costUsdForGeneration = (slug, params = {}) => {
  const priced = GEN_COSTS_USD[slug];
  if (priced == null) {
    const fallback = DEFAULT_GEN_COST_BY_OP[params.op] ?? DEFAULT_GEN_COST;
    console.warn(
      `[creditConfig] UNPRICED generation slug "${slug}" (op=${params.op || "?"}) — billing $${fallback}. ` +
        `Add it to GEN_COSTS_USD.`,
    );
    return fallback;
  }

  const scaling = GEN_COST_SCALING[slug];
  if (!scaling) return priced; // images bill per generation, not per second

  let cost = priced;
  const sec = Number(params.durationSec);
  if (Number.isFinite(sec) && sec > 0) cost *= sec / scaling.baselineSec;
  const resFactor = scaling.resolutionFactor?.[params.resolution];
  if (resFactor) cost *= resFactor;
  return cost;
};

/**
 * Credits for one image/video generation.
 * `params` ({ durationSec, resolution, op }) comes from the ACTUAL Fal payload,
 * so the charge tracks what we were really billed for.
 */
export const creditsForGeneration = (slug, params) => usdToCredits(costUsdForGeneration(slug, params));
