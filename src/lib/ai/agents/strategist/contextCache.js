/**
 * Section-level cache for strategist context. Stored on
 * conversation.metadata.strategist_cache. Each section carries its own TTL —
 * stale sections refetch, fresh sections serve from cache. First turn pays
 * full load cost; subsequent turns in the conversation hit cache.
 *
 * Cache shape:
 *   metadata.strategist_cache = {
 *     [section]: { data, fetched_at, schema_version }
 *   }
 *
 * Bump SCHEMA_VERSION any time a loader's output shape changes so prior
 * entries are treated as misses.
 */

// Bumped to 2 (2026-05-12): past_ad_sets now carry `campaign_name` for the
// intro-summary block. Old cached entries lack this field and would render
// "campaign name unavailable" for every past campaign until they expired.
//
// Bumped to 3 (2026-09-11): past_ad_sets now carry `campaign_objective` and
// `tagged_product_id`. An entry cached under v2 has neither, so every past campaign
// would read as untagged with an unknown objective for up to six hours — which is
// exactly the "absent tag" case that must not be mistaken for a negative.
const SCHEMA_VERSION = 3;

export const TTL = {
  business: 60 * 60 * 1000,                  // 1h — brand kit changes are user-driven
  economics: 60 * 60 * 1000,                 // 1h
  connections: 5 * 60 * 1000,                // 5min — connect/disconnect events
  // business_location carries `campaign_defaults` (region/pixel/audience the
  // user picks via the Defaults panel). Kept short so panel edits propagate
  // to the strategist's next turn quickly. The DB read is cheap.
  business_location: 60 * 1000,              // 60s — panel-edited defaults
  counts: 5 * 60 * 1000,                     // 5min — assets / campaigns shift slowly but cheaply
  products: 60 * 60 * 1000,                  // 1h — Shopify webhook busts on edit
  meta_account: 6 * 60 * 60 * 1000,          // 6h — pixel event volume cadence
  calibrated: 24 * 60 * 60 * 1000,           // 24h — past campaign rollup
  past_learnings: 24 * 60 * 60 * 1000,       // 24h — recompute on new completion
  audiences: 24 * 60 * 60 * 1000,            // 24h — daily refresh
  benchmarks: 90 * 24 * 60 * 60 * 1000,      // quarterly — slow-moving priors
  // Past Meta ad sets — full per-adset summary fed to relevanceMatcher (Call A).
  // 6h TTL matches meta_account; idle-gap delta poll invalidates earlier when
  // the user actually changed something in their Meta UI.
  past_meta_ad_sets: 6 * 60 * 60 * 1000,
};

/**
 * Hashed-key cache TTLs. These sections store { key, output, computed_at }
 * shapes (set/read directly by relevanceMatcher) — they are NOT consumed via
 * loadSection, because the invalidation rule is "cache key matches the new
 * compute key" rather than time-based. We keep the time ceiling as a safety
 * net.
 *
 *   - meta_relevance: invalidated by key change OR delta-poll detection that
 *     the underlying past Meta data changed. Time ceiling is large.
 *
 * NOTE: `funnel_estimate` and `funnel_estimate_grounded` used to live here.
 * They moved to the global funnel_estimate_cache table (see
 * funnelEstimateCache.js + migration 20260515) so the first user in a bucket
 * pays the LLM cost and every subsequent user (any conversation) hits warm
 * cache. The per-conversation entries on existing conversations will simply
 * expire from `metadata.strategist_cache` and stop being read.
 */
export const HASHED_CACHE_TTL = {
  meta_relevance: 7 * 24 * 60 * 60 * 1000,   // 7d safety ceiling
};

/**
 * Read a section from cache. Returns null if missing, stale, or schema-bumped.
 */
export function readCache(cache, section, ttlMs) {
  const entry = cache?.[section];
  if (!entry?.data || !entry?.fetched_at) return null;
  if (entry.schema_version !== SCHEMA_VERSION) return null;
  const age = Date.now() - new Date(entry.fetched_at).getTime();
  if (age >= ttlMs) return null;
  return entry.data;
}

/**
 * Build a cache entry. Returned object is what gets persisted, not what gets
 * returned to the caller — keep `data` extraction at the call site.
 */
export function buildCacheEntry(data) {
  return {
    data,
    fetched_at: new Date().toISOString(),
    schema_version: SCHEMA_VERSION,
  };
}

/**
 * Persist updated cache sections back to conversation.metadata. Best-effort;
 * fire-and-forget. Failures are logged, never blocking.
 */
export async function persistCacheUpdates(supabase, conversationId, userId, updates) {
  if (!updates || Object.keys(updates).length === 0) return;
  try {
    const { data: conv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    const existingMeta = conv?.metadata || {};
    const existingCache = existingMeta.strategist_cache || {};
    const merged = { ...existingMeta, strategist_cache: { ...existingCache, ...updates } };
    const { error } = await supabase
      .from("conversations")
      .update({ metadata: merged })
      .eq("id", conversationId)
      .eq("user_id", userId);
    if (error) console.warn("[strategist/cache] persist failed:", error.message);
  } catch (err) {
    console.warn("[strategist/cache] persist threw:", err.message);
  }
}

/**
 * Helper: get section data, either from cache or by running loader. Tracks
 * fresh fetches in `updates` for one-shot persistence at the end.
 */
export async function loadSection({ cache, updates, section, ttlMs, loader, onError = "warn" }) {
  const cached = readCache(cache, section, ttlMs);
  if (cached) return { data: cached, source: "cache" };
  try {
    const data = await loader();
    if (data !== undefined) {
      updates[section] = buildCacheEntry(data);
    }
    return { data: data ?? null, source: "fresh" };
  } catch (err) {
    if (onError === "warn") console.warn(`[strategist/loader:${section}]`, err.message);
    if (onError === "throw") throw err;
    return { data: null, source: "error", error: err.message };
  }
}

// ── Hashed-key cache (relevanceMatcher / funnelEstimator) ────────────────

/**
 * Read a hashed-key cached output. Returns the stored `output` only when
 *   1. entry exists for `section`,
 *   2. entry.key === computed key,
 *   3. entry.computed_at is within ttlMs.
 *
 * Cache shape:
 *   strategist_cache.{meta_relevance|funnel_estimate} = {
 *     key: "<sha256 hex>",
 *     output: <whatever the AI call returned>,
 *     computed_at: ISO,
 *     schema_version: SCHEMA_VERSION,
 *   }
 *
 * @param {Object} cache - metadata.strategist_cache
 * @param {string} section - "meta_relevance" or "funnel_estimate"
 * @param {string} key - computed cache key (hash)
 * @param {number} ttlMs - safety ceiling; 0/Infinity disables time check
 * @returns {*} — cached output or null
 */
export function readHashedCache(cache, section, key, ttlMs) {
  const entry = cache?.[section];
  if (!entry?.output || !entry?.computed_at || !entry?.key) return null;
  if (entry.schema_version !== SCHEMA_VERSION) return null;
  if (entry.key !== key) return null;
  if (Number.isFinite(ttlMs) && ttlMs > 0) {
    const age = Date.now() - new Date(entry.computed_at).getTime();
    if (age >= ttlMs) return null;
  }
  return entry.output;
}

/**
 * Build a hashed-key cache entry. Caller writes it into the updates bag the
 * same way as buildCacheEntry — persistCacheUpdates picks it up.
 *
 * @param {string} key - computed cache key
 * @param {*} output - the value to cache
 */
export function buildHashedCacheEntry(key, output) {
  return {
    key,
    output,
    computed_at: new Date().toISOString(),
    schema_version: SCHEMA_VERSION,
  };
}

/**
 * Invalidate a hashed-key cache section (e.g. when delta poll detects a
 * structural change in past Meta data, the relevance match becomes stale).
 *
 * @param {Object} updates - the bag persistCacheUpdates flushes
 * @param {string} section
 */
export function invalidateHashedCache(updates, section) {
  updates[section] = null;
}
