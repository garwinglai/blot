/**
 * v5 Phase F — D3: Google PageSpeed Insights (mobile).
 *
 * Master §17: "Calls Google PSI API for mobile LCP / Speed Index / TTFB.
 * Caches per URL 24h. Requires PSI_API_KEY env var; if missing, returns
 * { status: 'skipped', reason: 'missing_api_key' }."
 *
 * PSI free tier rate limits to 25k requests/day with key (400/day without).
 * 24h cache per URL keeps us well under even when many campaigns share
 * landing pages. Strategy is "mobile" because Meta traffic is overwhelmingly
 * mobile (~94% per Meta's reporting).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

import { memoize } from "./diagnosticCache";

const TIMEOUT_MS = 8000;
const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export async function check(url) {
  if (!url) return { status: "skipped", reason: "no_url" };
  const apiKey = process.env.PSI_API_KEY;
  if (!apiKey) return { status: "skipped", reason: "missing_api_key" };

  return memoize(`psi:${url}`, async () => {
    const qs = new URLSearchParams({
      url, strategy: "mobile", category: "performance", key: apiKey,
    });
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${ENDPOINT}?${qs}`, { signal: controller.signal });
      if (!res.ok) return { status: "psi_error", http: res.status };
      const data = await res.json();
      const audits = data?.lighthouseResult?.audits || {};
      return {
        status: "ok",
        lcp_ms: audits["largest-contentful-paint"]?.numericValue ?? null,
        speed_index_ms: audits["speed-index"]?.numericValue ?? null,
        ttfb_ms: audits["server-response-time"]?.numericValue ?? null,
        performance_score: data?.lighthouseResult?.categories?.performance?.score ?? null,
      };
    } catch (err) {
      const reason = err.name === "AbortError" ? "timeout" : err.message;
      return { status: "psi_unreachable", reason };
    } finally {
      clearTimeout(t);
    }
  });
}
