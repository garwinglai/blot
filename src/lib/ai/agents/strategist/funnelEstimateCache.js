/**
 * Global cache for AI Call B outputs (pure recall + grounded).
 *
 * Replaces the per-conversation hashed cache previously stored on
 * `conversation.metadata.strategist_cache.funnel_estimate{,_grounded}`.
 * Keyed on a canonical bucket so the FIRST user in a bucket pays the
 * LLM cost; every subsequent user in any conversation gets a warm hit.
 *
 * Bucket dimensions track everything the LLM materially reasons on.
 * Stub fields (`has_social`, `domain_age`, `pixel`) bucket to "unknown"
 * when there's no real data — that's forward-compatible: once data
 * pipelines are wired up, the cache diverges automatically.
 *
 * Backing table: public.funnel_estimate_cache (see migration 20260515).
 * Access: server-only via admin client. Users never read or write directly.
 * Cleanup: nightly cron deletes rows where `expires_at < now()` (TODO).
 * Kill switch: bump FUNNEL_CACHE_SCHEMA_VER to invalidate all entries.
 */

import { createHash } from "crypto";
import { createAdminClient } from "@/services/database/admin";
import { normalizeProductType } from "@/constants/productTypes";

// Bump on bucket-shape changes or material prompt changes.
// 2: sources carry the fetched page, and a grounded estimate keeps only citations to pages it
// actually fetched. Version 1 grounded entries were never checked, so none of them is reused.
// 3: traffic's CVR slot is the landing page view rate and engagement is Meta's post engagement,
// both with floors (applyValidationRules). Version 2 cached a signup rate and a CTR in those
// slots, so none of it is reused.
// 4: a metric comes only from a source reporting it, never derived from another. Version 3
// cached an engagement rate built from a CTR times 2 to 5.
export const FUNNEL_CACHE_SCHEMA_VER = 4;

// 7d — mirrors prior HASHED_CACHE_TTL.funnel_estimate. Sources rot beyond
// that; grounded results need re-fetch.
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const FULL_METRICS = ["cpm", "ctr", "cvr"];

/**
 * Every metric an estimate can carry, and the field it lands in. The one list: the schema, the
 * validation, both estimators and the projections read it, so a new metric is added once.
 *   frequency   — impressions per person reached over the month (awareness)
 *   engagement  — engagements per impression, in percent (engagement)
 */
export const METRIC_FIELDS = Object.freeze({
  cpm: "cpm_cents", ctr: "ctr_pct", cvr: "cvr_pct", frequency: "frequency", engagement: "engagement_rate_pct",
});

/** Every metric field null, for a declined estimate. */
export const NULL_METRICS = Object.freeze(Object.fromEntries(Object.values(METRIC_FIELDS).map((f) => [f, null])));

/**
 * The metrics a campaign's cost per result is built from, by what it optimizes for.
 *   reach       cost per 1,000 people reached = CPM x frequency
 *   engagement  cost per engagement = CPM / (1,000 x engagement rate)
 *   otherwise   cost per result = CPM / (CTR x CVR)
 */
export function metricsForEvent(event) {
  if (event === "REACH") return ["cpm", "frequency"];
  if (event === "POST_ENGAGEMENT") return ["cpm", "engagement"];
  return FULL_METRICS;
}

// ── Bucketing helpers ────────────────────────────────────────────────────

/**
 * Price bracket: 5 tiers covering impulse → luxury. Unknown when price
 * isn't set. Used for both `price_cents` and `aov_cents` (same buckets).
 *
 * The boundaries are tuned to how Meta benchmark publishers (WordStream,
 * Triple Whale, Revealbot) segment articles: sub-$100 impulse, $100+
 * considered, $500+ high-ticket, $1000+ luxury.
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
 * Q1 (Jan-Mar) ... Q4 (Oct-Dec). Null on invalid date.
 *
 * Uses getUTCMonth() so an ISO date like "2026-04-01" (parsed as UTC midnight)
 * doesn't shift across the month boundary in a non-UTC test runner.
 */
export function seasonQuarter(isoDate) {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const m = d.getUTCMonth() + 1;
  if (m <= 3) return "Q1";
  if (m <= 6) return "Q2";
  if (m <= 9) return "Q3";
  return "Q4";
}

/**
 * Social presence: tri-state. "unknown" distinguishes "we haven't
 * researched" from "we verified there's none" — both used to collapse
 * to false today, but the LLM should reason differently on each.
 */
export function bucketSocial(v) {
  if (v === true || v === "yes") return "yes";
  if (v === false || v === "no") return "no";
  return "unknown";
}

/**
 * Domain age: 4 tiers + unknown. Boundaries reflect Meta's trust signals
 * (new domains face delivery friction; established brands get smoother
 * auction performance).
 */
export function bucketDomainAge(days) {
  if (days == null || !Number.isFinite(days)) return "unknown";
  if (days < 90) return "new";
  if (days < 365) return "young";
  if (days < 365 * 3) return "established";
  return "mature";
}

/**
 * Pixel state: unknown / cold / warming / warm. "unknown" means user
 * hasn't connected Meta or we don't have pixel data — distinct from a
 * verified-but-cold pixel (Meta connected, <50 lifetime events).
 *
 * Boundaries align with Meta's learning-phase exit threshold (50 events
 * per ad set per week) and the "post-learning, stable delivery" mark
 * (~500 events giving the algorithm reliable signal).
 */
export function bucketPixelState(events) {
  // Accepts the literal string "unknown" as well as null/undefined — callers
  // upstream pass "unknown" when there's no data pipeline (e.g., Meta not
  // connected). Without this guard, "unknown" < 50 is false in JS (string vs
  // number coerces to NaN), and the function would silently return "warm".
  if (events == null || !Number.isFinite(events)) return "unknown";
  if (events < 50) return "cold";
  if (events < 500) return "warming";
  return "warm";
}

/** Uppercase + sort country list. Stable across input ordering / case. */
export function sortedUpper(countries) {
  if (!Array.isArray(countries)) return [];
  return countries
    .filter((c) => typeof c === "string" && c.length > 0)
    .map((c) => c.toUpperCase().trim())
    .sort();
}

/** Snap radius to 10-mile bins to absorb floating-point variance. */
export function snapTo10(miles) {
  if (miles == null || !Number.isFinite(miles)) return null;
  return Math.round(miles / 10) * 10;
}

// ── Canonical bucket + key ───────────────────────────────────────────────

/**
 * Build the canonical bucket. Same inputs → same bucket → same cache_key.
 * Order of keys is fixed (JSON.stringify preserves insertion order in modern
 * V8) so two callers with identical inputs always hash to the same key.
 *
 * @param {Object} args
 * @param {Object} args.product - { industry, type, price_cents, aov_cents }
 * @param {Object} args.intent - { planned_audience_role, planned_geo, planned_optimization_event, current_iso_date }
 * @param {Object} args.brand - { recognition_signal, has_social_presence, domain_age_days }
 * @param {Object} args.pixel - { event_count_lifetime }
 * @param {string[]} [args.metrics] - subset of FULL_METRICS for partial-mode calls
 */
export function canonicalBucket({ product, intent, brand, pixel, metrics = FULL_METRICS }) {
  return {
    industry:          product?.industry || null,
    product_type:      normalizeProductType(product?.type),
    price_bracket:     bucketPrice(product?.price_cents),
    aov_bracket:       bucketAov(product?.aov_cents),
    audience_role:     intent?.planned_audience_role || null,
    geo_countries:     sortedUpper(intent?.planned_geo?.countries),
    geo_radius_bin:    snapTo10(intent?.planned_geo?.radius_miles),
    opt_event:         intent?.planned_optimization_event || null,
    season_quarter:    seasonQuarter(intent?.current_iso_date),
    brand_recognition: brand?.recognition_signal || "unknown",
    has_social:        bucketSocial(brand?.has_social_presence),
    domain_age_bucket: bucketDomainAge(brand?.domain_age_days),
    pixel_state:       bucketPixelState(pixel?.event_count_lifetime),
    metrics:           [...metrics].sort().join(","),
    schema_ver:        FUNNEL_CACHE_SCHEMA_VER,
  };
}

export function computeCacheKey(bucket) {
  return createHash("sha256").update(JSON.stringify(bucket)).digest("hex");
}

// ── Read / write ─────────────────────────────────────────────────────────

/**
 * Read a cached funnel estimate. Returns the stored output + cache_key when
 * a matching, non-expired entry exists; null on miss / stale / error. On
 * any DB error we return null so the caller falls through to the LLM —
 * cache is best-effort, never blocking.
 *
 * @param {"pure_recall"|"grounded"} kind
 * @param {Object} bucket — from canonicalBucket(...)
 * @returns {Promise<{output: Object, cache_key: string} | null>}
 */
export async function readCache(kind, bucket) {
  if (!kind || !bucket) return null;
  const cacheKey = computeCacheKey(bucket);
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("funnel_estimate_cache")
      .select("output, schema_ver, expires_at, kind")
      .eq("cache_key", cacheKey)
      .maybeSingle();
    if (error) {
      console.warn("[funnelCache:read] DB error:", error.message);
      return null;
    }
    if (!data) return null;
    if (data.kind !== kind) return null;
    if (data.schema_ver !== FUNNEL_CACHE_SCHEMA_VER) return null;
    if (new Date(data.expires_at).getTime() <= Date.now()) return null;
    return { output: data.output, cache_key: cacheKey };
  } catch (err) {
    console.warn("[funnelCache:read] threw:", err.message);
    return null;
  }
}

/**
 * Write a cached funnel estimate. Uses plain upsert (UPDATE-on-conflict)
 * so an expired row gets refreshed when the next caller pays the LLM cost.
 *
 * NOTE: previously this passed `ignoreDuplicates: true` to favor "first
 * writer wins" on concurrent cold-miss writes. That caused a perpetual-MISS
 * bug: once a row expired, every subsequent write was a no-op and the row
 * stayed stale, forcing every chat turn to re-invoke the LLM. The LLM
 * outputs for identical buckets are functionally equivalent, so letting a
 * concurrent writer overwrite is harmless; the in-process inFlight dedup
 * in funnelEstimator.js already prevents same-process duplicate LLM calls.
 *
 * @param {"pure_recall"|"grounded"} kind
 * @param {Object} bucket — from canonicalBucket(...)
 * @param {Object} output — the LLM response to cache
 */
export async function writeCache(kind, bucket, output) {
  if (!kind || !bucket || !output) return null;
  const cacheKey = computeCacheKey(bucket);
  const computedAt = new Date();
  const expiresAt = new Date(computedAt.getTime() + TTL_MS);
  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("funnel_estimate_cache")
      .upsert(
        {
          cache_key: cacheKey,
          kind,
          bucket,
          output,
          schema_ver: FUNNEL_CACHE_SCHEMA_VER,
          computed_at: computedAt.toISOString(),
          expires_at: expiresAt.toISOString(),
        },
        { onConflict: "cache_key" },
      );
    if (error) console.warn("[funnelCache:write] DB error:", error.message);
  } catch (err) {
    console.warn("[funnelCache:write] threw:", err.message);
  }
  return cacheKey;
}

// Exported for unit tests of the pure helpers.
export const __test__ = {
  bucketPrice, bucketAov, seasonQuarter,
  bucketSocial, bucketDomainAge, bucketPixelState,
  sortedUpper, snapTo10,
  canonicalBucket, computeCacheKey,
};
