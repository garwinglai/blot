/**
 * Canonical bucket utilities for ad_outcomes + threshold generator.
 *
 * Distinct from funnelEstimator's `canonicalBucket()` (in
 * funnelEstimateCache.js) — that one estimates auction dynamics
 * (CPM/CTR/CVR) and cares about pixel maturity, brand recognition,
 * and season. This one tracks per-ad verdicts + thresholds and
 * cares about budget, objective, and optimization event instead.
 *
 * Shared core dimensions (industry, product_type, price_tier,
 * audience_role) are extracted to keep the two functions from
 * drifting. Use-case-specific dimensions extend the core.
 *
 * See memory: [[layered-llm-architecture]], [[threshold-cascade]],
 * [[ad-outcomes-layer]].
 */

import { createHash } from "crypto";
import { normalizeProductType } from "@/constants/productTypes";

// Bump on bucket-shape changes (adds/removes a dimension) so existing
// caches + ad_outcomes buckets invalidate cleanly.
export const OUTCOMES_BUCKET_SCHEMA_VER = 1;

// ── Bucketing helpers ────────────────────────────────────────────────────

/**
 * Price/AOV tier. Mirrors funnelEstimateCache.bucketPrice — keep the
 * boundaries identical so reasoning about a product is consistent
 * across the two buckets. Boundaries tuned to how Meta benchmark
 * publishers segment articles (impulse / considered / high-ticket /
 * luxury).
 *
 * Cents in (or null/0 → "unknown"). Used for both `price_cents` and
 * `aov_cents`; same buckets.
 */
export function bucketPrice(priceCents) {
  if (priceCents == null || priceCents <= 0) return "unknown";
  if (priceCents < 2500) return "0_25";
  if (priceCents < 7500) return "25_75";
  if (priceCents < 20000) return "75_200";
  if (priceCents < 100000) return "200_1000";
  return "1000_plus";
}

export const bucketAov = bucketPrice;

/**
 * Daily budget tier. Five brackets reflecting Meta's optimization
 * regimes:
 *   ultra_low — <$15/day: learning phase often never exits
 *   low       — $15-50/day: minimum viable, 1-2 ads
 *   mid       — $50-200/day: typical small-business, 3-6 ads
 *   high      — $200-500/day: serious, 6-15 ads
 *   enterprise — $500+/day: scale tier, 15-30 ads
 *
 * Source: Meta's own learning-phase exit guidance (50 conversions /
 * ad set / week) intersected with typical ecom CPAs.
 */
export function bucketBudget(dailyBudgetCents) {
  if (dailyBudgetCents == null || dailyBudgetCents <= 0) return "unknown";
  if (dailyBudgetCents < 1500) return "ultra_low";   // <$15/day
  if (dailyBudgetCents < 5000) return "low";         // $15-50
  if (dailyBudgetCents < 20000) return "mid";        // $50-200
  if (dailyBudgetCents < 50000) return "high";       // $200-500
  return "enterprise";                                // $500+
}

// ── Shared core dimensions (do not drift across bucket functions) ───────

/**
 * Core dimensions shared by both funnelEstimator's bucket and the
 * outcomes bucket. Keeps the "what product / who / where" axis
 * consistent across systems.
 *
 * @param {Object} args
 * @param {Object} args.product - { industry, type, aov_cents }
 * @param {Object} args.intent  - { planned_audience_role }
 */
export function coreBucketDimensions({ product, intent }) {
  return {
    industry:      product?.industry || null,
    product_type:  normalizeProductType(product?.type),
    aov_bracket:   bucketAov(product?.aov_cents),
    audience_role: intent?.planned_audience_role || null,
  };
}

// ── canonicalBucketForOutcomes — 7 dimensions ────────────────────────────

/**
 * Bucket for ad_outcomes + threshold generator.
 *
 * 7 dimensions: core (4) + budget_tier + optimization_event + objective.
 *
 * Notably absent vs funnelEstimator's bucket: no pixel maturity (not
 * relevant to thresholds), no brand recognition (LLM threshold reasoning
 * doesn't lean on this), no season (captured in metrics_at_verdict
 * timestamp on ad_outcomes; threshold cache uses season-aware
 * invalidation separately).
 *
 * No geo: thresholds are mostly geo-stable in this rough granularity
 * (fatigue, kill, scale work similarly across geos). Adding geo would
 * fragment cache without clear benefit; revisit if cache-miss analytics
 * say otherwise.
 *
 * @param {Object} args
 * @param {Object} args.product - { industry, type, aov_cents }
 * @param {Object} args.intent  - { planned_audience_role, planned_optimization_event, planned_daily_budget_cents, objective }
 * @returns {Object} canonical bucket object (key order is fixed so JSON.stringify produces consistent output)
 */
export function canonicalBucketForOutcomes({ product, intent }) {
  return {
    ...coreBucketDimensions({ product, intent }),
    budget_tier:        bucketBudget(intent?.planned_daily_budget_cents),
    optimization_event: intent?.planned_optimization_event || null,
    objective:          intent?.objective || null,
    schema_ver:         OUTCOMES_BUCKET_SCHEMA_VER,
  };
}

/**
 * sha256 hex of the canonical bucket. Deterministic — same inputs
 * always produce the same key. Used as the cache_key /
 * ad_outcomes.bucket_key string.
 */
export function computeOutcomesBucketKey(bucket) {
  return createHash("sha256").update(JSON.stringify(bucket)).digest("hex");
}

/**
 * Convenience: build bucket + compute key in one call. Returns
 * `{ bucket, bucket_key }`.
 */
export function canonicalBucketWithKey(args) {
  const bucket = canonicalBucketForOutcomes(args);
  const bucket_key = computeOutcomesBucketKey(bucket);
  return { bucket, bucket_key };
}

// Exported for unit tests of the pure helpers.
export const __test__ = {
  bucketPrice,
  bucketAov,
  bucketBudget,
  coreBucketDimensions,
  canonicalBucketForOutcomes,
  computeOutcomesBucketKey,
};
