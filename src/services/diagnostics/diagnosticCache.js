/**
 * v5 Phase F — Shared 24h in-memory cache for diagnostic services.
 *
 * Per master §17: "Caching layer: 24h cache on all diagnostic results."
 * This is in-memory only — fine for the cron + manual-trigger paths since
 * they share a single Vercel function instance for the duration of a run.
 * Cross-instance dedup is unnecessary at v5 scale and a stored cache is
 * deferred to v1.1+ if read latency hurts (master §18 same precedent).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

const TTL_MS = 24 * 60 * 60 * 1000;
const store = new Map();

export function getCached(key) {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

export function setCached(key, value) {
  store.set(key, { value, at: Date.now() });
  return value;
}

export async function memoize(key, producer) {
  const cached = getCached(key);
  if (cached !== null) return cached;
  const value = await producer();
  return setCached(key, value);
}

// Test helper — clears the cache between unit-test runs so they don't leak.
export function _resetCacheForTests() {
  store.clear();
}
