/**
 * ScrapeCreators HTTP client — the single place auth, timeout, retry, and error
 * normalization live so endpoint wrappers (adLibrary, instagram) stay thin.
 *
 *   scGet(path, params) → parsed JSON  | throws { message, status }
 *
 * Provider is swappable on purpose: competitor research data is a commodity
 * (ScrapeCreators today, Apify/Bright Data tomorrow). Keep all provider-specific
 * knowledge in this folder so the agent tools never import a vendor directly.
 */

const BASE = "https://api.scrapecreators.com";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function getKey() {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) throw new Error("SCRAPECREATORS_API_KEY is not configured");
  return key;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET a ScrapeCreators endpoint with the x-api-key header.
 * @param {string} path — e.g. "/v1/facebook/adLibrary/search/ads"
 * @param {Object} params — query params (null/undefined dropped)
 * @returns {Promise<Object>} parsed JSON body (caller reads its own shape)
 */
export async function scGet(path, params = {}, { timeoutMs = DEFAULT_TIMEOUT_MS, maxRetries = DEFAULT_MAX_RETRIES } = {}) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    url.searchParams.set(k, String(v));
  }
  const headers = { "x-api-key": getKey() };

  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        const err = new Error(`ScrapeCreators ${path} returned HTTP ${res.status}`);
        err.status = res.status;
        if (RETRYABLE_STATUS.has(res.status) && attempt < maxRetries) {
          lastErr = err;
          await sleep(500 * 2 ** attempt);
          continue;
        }
        throw err;
      }
      const json = await res.json();
      if (json?.success === false) {
        throw new Error(json.error || `ScrapeCreators ${path} returned success:false`);
      }
      return json;
    } catch (err) {
      lastErr = err;
      const transient = err.name === "TimeoutError" || RETRYABLE_STATUS.has(err.status);
      if (!transient || attempt === maxRetries) break;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr;
}
