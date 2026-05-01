/**
 * v5 Phase F — D2: URL availability check.
 *
 * Master §17: "HEAD request + redirect chain + 4xx/5xx check on the
 * destination URL. Returns structured result. 24h in-memory cache keyed
 * by URL."
 *
 * Times out at 4s — analyzer cron has bigger fish to fry than waiting on
 * a hung site. Treats network errors as `unreachable` (distinct from
 * 4xx/5xx). Some shopping sites block HEAD; falls back to GET on 405.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

import { memoize } from "./diagnosticCache";

const TIMEOUT_MS = 4000;

async function probe(url, method = "HEAD") {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method, redirect: "follow", signal: controller.signal });
    return { ok: res.ok, status: res.status, finalUrl: res.url, redirected: res.redirected };
  } finally {
    clearTimeout(t);
  }
}

export async function check(url) {
  if (!url || typeof url !== "string") {
    return { status: "skipped", reason: "no_url" };
  }
  return memoize(`url:${url}`, async () => {
    try {
      let result = await probe(url, "HEAD");
      if (result.status === 405) result = await probe(url, "GET");
      if (result.status >= 500) return { status: "server_error", http: result.status, url: result.finalUrl };
      if (result.status >= 400) return { status: "client_error", http: result.status, url: result.finalUrl };
      if (result.status >= 300) return { status: "redirect", http: result.status, url: result.finalUrl };
      return { status: "ok", http: result.status, url: result.finalUrl, redirected: result.redirected };
    } catch (err) {
      const reason = err.name === "AbortError" ? "timeout" : err.message;
      return { status: "unreachable", reason };
    }
  });
}
