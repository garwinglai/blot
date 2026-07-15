/**
 * Retry a Supabase write on TRANSIENT NETWORK failures only.
 *
 * Supabase writes go over HTTP (undici fetch). A dropped connection surfaces as
 * "TypeError: fetch failed" / ECONNRESET / stale keep-alive — not an HTTP
 * status, not a validation error. Those are worth a quick retry so an
 * expensive-to-rebuild operation (like a generated campaign plan) isn't thrown
 * away over a momentary blip and the user forced to re-run the whole build.
 *
 * Real errors (RLS, unique constraint, bad column) come back as a Postgrest
 * error and are returned immediately, never retried. We also match ONLY
 * connection-level failures, where the request almost certainly never committed
 * server-side — so retrying an INSERT won't create a duplicate row.
 */

const TRANSIENT =
  /fetch failed|econnreset|econnrefused|etimedout|enotfound|eai_again|und_err|socket hang up|network request failed/i;

/** True when an error (or its message) looks like a transient network failure. */
export function isTransientNetworkError(errOrMessage) {
  const msg = String(errOrMessage?.message ?? errOrMessage ?? "");
  return TRANSIENT.test(msg);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Run a Supabase query, retrying on transient network failures.
 * @param {() => Promise<{ data:any, error:any }>} run — MUST re-create the query
 *   each call (a fresh `.from(...).insert(...)` chain) so each attempt re-executes.
 * @param {{ attempts?: number, baseDelayMs?: number }} [opts]
 * @returns {Promise<{ data:any, error:any }>}
 */
export async function retryDbWrite(run, { attempts = 3, baseDelayMs = 200 } = {}) {
  let result;
  for (let i = 0; i < attempts; i++) {
    try {
      result = await run();
      // supabase-js returns { data, error } — only retry transient network errors.
      if (!result?.error || !isTransientNetworkError(result.error)) return result;
    } catch (err) {
      // Some paths throw instead of returning { error }; treat the same way.
      if (!isTransientNetworkError(err) || i === attempts - 1) throw err;
      result = { data: null, error: err };
    }
    if (i < attempts - 1) await sleep(baseDelayMs * 2 ** i); // 200ms, then 400ms
  }
  return result;
}
