/**
 * How fast the page an ad points at actually loads, for real people on phones.
 *
 * ⚠️ SPEED IS A LEAK THE AD NUMBERS CANNOT SEE. Meta reports a link click the
 * moment someone taps; it never learns that a third of them left before the page
 * drew. That gap shows up in the fact sheet as a click-to-landing-page-view drop
 * with no cause attached, so the read blames the offer or the audience and
 * recommends new creative for a problem no creative can fix.
 *
 * FIELD DATA BEATS LAB DATA AND WE PREFER IT. `loadingExperience` is Chrome's
 * record of what real visitors on real phones and real networks experienced over
 * 28 days. The Lighthouse numbers are one simulated run from Google's machine —
 * useful, and the only thing available for a page with too little traffic, but a
 * lab result is a prediction and a field result is a measurement. Both are
 * returned, labelled, so the analyst never presents one as the other.
 *
 * ⚠️ REQUIRES PAGESPEED_API_KEY. Google closed the unkeyed path — an anonymous
 * request now returns 429 with a daily quota of literally zero, which reads like
 * rate limiting and is actually a permanent no (probed 2026-08-21). Without the
 * key this returns null and the analysis runs exactly as it did before, because a
 * missing speed read must never cost the owner their whole report.
 */

import { getCreative } from "@/services/meta/ads";
import { isWebUrl, normalizeWebUrl } from "./landingPage";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

const PSI_URL = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

/**
 * How long the ANALYSIS will wait, and how long the request itself gets.
 *
 * ⚠️ MEASURED, NOT GUESSED. A cold Lighthouse pass on blot.dev took 34s and then
 * 20s; Google caches its own result, so the two calls after that came back in
 * ~180ms. The rest of this batch (the landing-page scrape and its screenshots)
 * runs about 16s, so anything over that makes the speed read the one thing the
 * owner waits on — and a page-load number is never worth thirty seconds of dead
 * air in front of their report.
 *
 * So the analysis waits DEADLINE_MS and no longer. When the request is slower it
 * keeps running in the background and fills the cache, which means the very first
 * analysis of a cold URL goes without a speed read and every one after it gets
 * the number instantly. Sitting through the cold run once, on the report you were
 * actually waiting for, is the worse trade.
 */
const DEADLINE_MS = 8000;
const REQUEST_TIMEOUT_MS = 60000;

/**
 * Speed by URL, memoized. Same shape and reasoning as the landing-page scrape
 * cache: module-level, so a warm Fluid instance serves later analyses from it.
 * Six hours because a page's load profile does not move faster than that, and it
 * matches the pixel-volume cache so the two stay legible together.
 */
const SPEED_TTL_MS = 6 * 60 * 60 * 1000;
const SPEED_CACHE_MAX = 20;
const speedCache = new Map();

/** Test seam — the cache is module-level, so suites asserting fetch counts need a reset. */
export function clearSpeedCache() {
  speedCache.clear();
}

/** Chrome's own thresholds for the Core Web Vitals, in the units PSI reports. */
const VITALS = Object.freeze({
  LARGEST_CONTENTFUL_PAINT_MS: { key: "largest_contentful_paint_ms", good: 2500, poor: 4000 },
  INTERACTION_TO_NEXT_PAINT: { key: "interaction_to_next_paint_ms", good: 200, poor: 500 },
  CUMULATIVE_LAYOUT_SHIFT_SCORE: { key: "cumulative_layout_shift", good: 0.1, poor: 0.25 },
});

/** PSI's field categories are SHOUTED; the analyst reads plain words. */
const CATEGORY = { FAST: "good", AVERAGE: "needs work", SLOW: "poor" };

/**
 * The URL the money points at — the same rule the routine page audit uses, so the
 * two reads normally describe the same page and always name the URL they measured.
 */
async function topDestination(accessToken, facts) {
  const ads = [...(facts.ads || [])].sort((a, b) => (b.spend || 0) - (a.spend || 0));
  for (const ad of ads.slice(0, 3)) {
    let url = ad.linkUrl || null;
    if (!url && ad.creativeId && accessToken) {
      url = (await getCreative(accessToken, ad.creativeId).catch(() => null))?.linkUrl || null;
    }
    url = normalizeWebUrl(url);
    if (isWebUrl(url)) return url;
  }
  return null;
}

/** Real-visitor numbers, or null when the page has too little traffic to have any. */
function readField(loadingExperience) {
  const metrics = loadingExperience?.metrics;
  if (!metrics) return null;
  const out = { overall: CATEGORY[loadingExperience.overall_category] || null };
  for (const [name, spec] of Object.entries(VITALS)) {
    const m = metrics[name];
    if (!m || m.percentile == null) continue;
    // CLS arrives multiplied by 100 so it can travel as an integer.
    const value = name === "CUMULATIVE_LAYOUT_SHIFT_SCORE" ? m.percentile / 100 : m.percentile;
    out[spec.key] = value;
    out[`${spec.key}_verdict`] = value <= spec.good ? "good" : value <= spec.poor ? "needs work" : "poor";
  }
  return Object.keys(out).length > 1 ? out : null;
}

/** One simulated mobile run. A prediction, and labelled as one everywhere it is used. */
function readLab(lighthouseResult) {
  const audits = lighthouseResult?.audits;
  if (!audits) return null;
  const ms = (k) => (audits[k]?.numericValue != null ? Math.round(audits[k].numericValue) : null);
  const score = lighthouseResult?.categories?.performance?.score;
  return {
    performance_score: score != null ? Math.round(score * 100) : null,
    largest_contentful_paint_ms: ms("largest-contentful-paint"),
    first_contentful_paint_ms: ms("first-contentful-paint"),
    total_blocking_time_ms: ms("total-blocking-time"),
    speed_index_ms: ms("speed-index"),
    cumulative_layout_shift:
      audits["cumulative-layout-shift"]?.numericValue != null
        ? Math.round(audits["cumulative-layout-shift"].numericValue * 1000) / 1000
        : null,
  };
}

/**
 * Turn a PSI response into the speed fact. Pure, so the shape is testable without
 * a key or a network.
 */
export function readPageSpeed(url, payload) {
  const field = readField(payload?.loadingExperience);
  const lab = readLab(payload?.lighthouseResult);
  if (!field && !lab) return null;
  return {
    url,
    strategy: "mobile",
    // ⚠️ WHICH ONE THE VERDICT RESTS ON, STATED. Presenting a simulated run as
    // what visitors experienced is the one way this fact can mislead.
    source: field ? "real visitors (Chrome, last 28 days)" : "one simulated mobile run (no real-visitor data for this page yet)",
    field,
    lab,
  };
}

/**
 * The speed fact for this campaign's destination, or null.
 *
 * Never throws and never blocks: no key, no destination, a timeout, a quota error
 * or a page Google cannot reach all return null, and the analysis proceeds without
 * a speed read rather than without a report.
 */
export async function resolvePageSpeed(accessToken, facts) {
  const key = process.env.PAGESPEED_API_KEY;
  if (!key) return null;
  const url = await topDestination(accessToken, facts);
  if (!url) return null;

  const hit = speedCache.get(url);
  if (hit && Date.now() - hit.at < SPEED_TTL_MS) return hit.promise;

  const promise = runPageSpeed(url, key);
  speedCache.set(url, { at: Date.now(), promise });
  // A failure must not be cached for six hours — that turns one flaky call into a
  // dead reading for the rest of the day. Evict only OUR entry; a later caller may
  // already have replaced it.
  promise
    .then((v) => { if (v === null && speedCache.get(url)?.promise === promise) speedCache.delete(url); })
    .catch(() => { if (speedCache.get(url)?.promise === promise) speedCache.delete(url); });
  if (speedCache.size > SPEED_CACHE_MAX) {
    const oldest = speedCache.keys().next().value;
    if (oldest !== url) speedCache.delete(oldest);
  }

  // Wait only as long as the rest of the batch would have taken anyway. The
  // request carries on either way and its result lands in the cache.
  return Promise.race([promise, new Promise((r) => setTimeout(() => r(null), DEADLINE_MS))]);
}

/** The request itself, cached by URL. Never throws — every failure is a null. */
async function runPageSpeed(url, key) {
  const params = new URLSearchParams({ url, strategy: "mobile", category: "PERFORMANCE", key });
  try {
    const res = await fetch(`${PSI_URL}?${params}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const payload = await res.json();
    if (!res.ok || payload?.error) {
      dogfoodLog(`[BLOT DOGFOOD] pagespeed: ${url} failed — ${payload?.error?.message || res.status}`);
      return null;
    }
    const speed = readPageSpeed(url, payload);
    dogfoodLog(
      speed
        ? `[BLOT DOGFOOD] pagespeed: ${url} — ${speed.source}, LCP ${speed.field?.largest_contentful_paint_ms ?? speed.lab?.largest_contentful_paint_ms}ms`
        : `[BLOT DOGFOOD] pagespeed: ${url} returned no usable metrics`,
    );
    return speed;
  } catch (err) {
    dogfoodLog(`[BLOT DOGFOOD] pagespeed: ${url} errored — ${err.message}`);
    return null;
  }
}
