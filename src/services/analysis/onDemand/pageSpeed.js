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
 * ⚠️ 60s, AND IT IS NOT A UI TIMEOUT. Nothing waits on this call — the durable
 * cache starts it and stores whatever comes back, so the only job of this number
 * is to stop a hung socket living forever. Cold Lighthouse passes measured 17.6,
 * 18.6, 20.1, 23.1, 26.3, 29.9, 30.3 and 34.5 seconds, so 60 clears the tail with
 * room to spare. How long a CALLER is willing to wait is its own decision, made
 * per surface in pageSpeedCache.readSpeed.
 */
export const REQUEST_TIMEOUT_MS = 60000;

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
export async function campaignDestination(accessToken, facts) {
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

/**
 * WHAT GOOGLE MEASURED AS THE CAUSE, per file, with the time it costs.
 *
 * ⚠️ THIS WAS IN EVERY RESPONSE ALL ALONG AND WE THREW IT AWAY. readLab took six timing numbers out
 * of a Lighthouse report and discarded ~50 audits, several of which name the exact files that are
 * slow and the milliseconds each one costs. So Blot had "4.4 seconds" and nothing else, and filled
 * the gap the way models do: it invented "serve the above-fold images as AVIF instead of WebP"
 * WHILE HOLDING a response that named the real files and the real saving. Then "lazy-load your
 * below-fold images". Then a CDN cache fix the desktop run disproved. Three developer tickets, all
 * guesses, all avoidable from data already paid for.
 *
 * ⚠️ ONLY WHAT LIGHTHOUSE FLAGGED, AND ONLY IF IT IS WORTH A SENTENCE. A failing score plus a
 * saving under 150ms is noise, and a report padded with sub-tenth-of-a-second items teaches the
 * owner to skim the one that matters.
 */
const OPPORTUNITY_AUDITS = [
  "largest-contentful-paint-element",
  "render-blocking-resources",
  "unused-javascript",
  "unused-css-rules",
  "modern-image-formats",
  "uses-optimized-images",
  "uses-responsive-images",
  "efficient-animated-content",
  "uses-text-compression",
  "server-response-time",
  "third-party-summary",
];

/** Under this, naming it costs more attention than the fix saves. */
const MIN_SAVINGS_MS = 150;
/** Enough to act on. A list of ten is a list nobody reads. */
const MAX_OPPORTUNITIES = 4;
/** Two files name the culprit; ten is a build log. */
const MAX_FILES = 2;

/**
 * ⚠️ A BUILD ARTIFACT'S NAME IS NOT A NAME. Bundlers fingerprint their output with a hash of its
 * contents — `9160-20d9f40764528c46.js` — so browsers re-download it when it changes. Which means
 * the name is different after every deploy, and "trim 9160-20d9f40764528c46.js" points at a file
 * that will not exist tomorrow. Live on blot.dev that was one of the two files Blot named.
 *
 * The one thing it does tell an owner is WHOSE code it is, so that is what it says instead. A
 * stable name like `sdk.js` survives untouched: those are the third-party scripts someone added on
 * purpose, and they are the actionable half.
 */
const HASHED = /[0-9a-f]{8,}/i;
const OWN_CODE = "your own app code";

function describeFile(url) {
  try {
    const u = new URL(url);
    const name = u.pathname.split("/").filter(Boolean).pop() || u.hostname;
    if (HASHED.test(name)) return OWN_CODE;
    return name.length > 40 ? `${name.slice(0, 37)}…` : name;
  } catch {
    return String(url || "").slice(0, 40);
  }
}

function readOpportunities(audits) {
  if (!audits) return [];
  const out = [];
  for (const id of OPPORTUNITY_AUDITS) {
    const a = audits[id];
    if (!a) continue;
    // score null means "informational, not scored" — those still carry the LCP element, which is
    // the single most useful line in the whole report.
    const failing = a.score == null || a.score < 0.9;
    if (!failing) continue;
    /**
     * ⚠️ third-party-summary IS THE ONE THAT MATTERS ON A HOSTED PLATFORM, AND IT WAS COMING BACK
     * EMPTY. It reports per-VENDOR, so its items carry `entity` and its total lives under
     * `details.summary.wastedMs` — neither of which the opportunity shape reads. So the audit a
     * Shopify merchant can actually act on ("Junip costs you 300ms") produced nothing, while the
     * ones they cannot ("reduce unused JavaScript" in a theme bundle) came through fine.
     */
    const savingsMs = Math.round(
      a.details?.overallSavingsMs
      ?? a.details?.summary?.wastedMs
      ?? (id === "server-response-time" ? a.numericValue : 0)
      ?? 0,
    );
    const savingsKb = a.details?.overallSavingsBytes ? Math.round(a.details.overallSavingsBytes / 1024) : null;
    const items = Array.isArray(a.details?.items) ? a.details.items : [];
    // The LCP element audit nests its node one level deeper than the opportunity audits do.
    const node = items[0]?.node || items[0]?.items?.[0]?.node || null;
    // Deduped BEFORE the cap: three hashed chunks all describe to the same thing, and a list
    // reading "your own app code, your own app code" is worse than naming one file.
    // A vendor NAME beats a filename wherever there is one: "Junip" is a thing an owner recognises
    // and can decide about, where a bundle path is not. `entity` is a string on older Lighthouse
    // and { text } on newer.
    const named = items.map((i) => (typeof i.entity === "string" ? i.entity : i.entity?.text)).filter(Boolean);
    const files = named.length
      ? [...new Set(named)].slice(0, MAX_FILES)
      : [...new Set(items.map((i) => i.url).filter(Boolean).map(describeFile))].slice(0, MAX_FILES);
    if (id !== "largest-contentful-paint-element" && savingsMs < MIN_SAVINGS_MS && !node) continue;
    out.push({
      id,
      title: a.title || id,
      savings_ms: savingsMs || null,
      savings_kb: savingsKb,
      element: node?.nodeLabel || node?.snippet?.slice(0, 80) || null,
      files: files.length ? files : null,
    });
  }
  // The LCP element first when present — it names WHAT the visitor is waiting for, which frames
  // every other line. Then by what each one actually saves.
  return out
    .sort((a, b) => (b.id === "largest-contentful-paint-element" ? 1 : 0) - (a.id === "largest-contentful-paint-element" ? 1 : 0)
      || (b.savings_ms || 0) - (a.savings_ms || 0))
    .slice(0, MAX_OPPORTUNITIES);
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
    // What Google measured as the CAUSE. The difference between "your page is slow" and "your hero
    // image is 1.2MB and it is what people are waiting for".
    opportunities: readOpportunities(audits),
  };
}

/**
 * Turn a PSI response into the speed fact. Pure, so the shape is testable without
 * a key or a network.
 */
export function readPageSpeed(url, payload, strategy = "mobile") {
  // ⚠️ FALL BACK TO THE WHOLE SITE'S REAL VISITORS BEFORE GIVING UP ON REAL DATA.
  // Chrome only reports a URL once it has enough traffic of its own, so a brand new
  // ad landing page has none — while the DOMAIN it sits on often has plenty. Google
  // returns both in the same response at no extra cost, and origin-level real
  // visitors beat a simulation for judging whether a site is slow. Marked as
  // site-wide so it is never quoted as this page's own measurement.
  const urlField = readField(payload?.loadingExperience);
  const originField = urlField ? null : readField(payload?.originLoadingExperience);
  const field = urlField || (originField && { ...originField, scope: "whole site" });
  const lab = readLab(payload?.lighthouseResult);
  if (!field && !lab) return null;
  return {
    url,
    // ⚠️ WHERE THE VISITOR ACTUALLY LANDED, WHICH IS NOT ALWAYS WHERE THE AD POINTS.
    // blot.dev 301s to www.blot.dev, so every paid click pays a redirect hop before
    // the page even begins. Nothing else in the report can see that, and the ad can
    // simply be pointed at the final address.
    final_url: payload?.lighthouseResult?.finalUrl || payload?.lighthouseResult?.finalDisplayedUrl || null,
    strategy,
    // ⚠️ WHICH ONE THE VERDICT RESTS ON, STATED. Presenting a simulated run as
    // what visitors experienced is the one way this fact can mislead.
    source: urlField
      ? "real visitors to this page (Chrome, last 28 days)"
      : originField
        ? "real visitors to this SITE, not this page specifically (Chrome, last 28 days) — this page alone has too little traffic to report"
        : `one simulated ${strategy} run (no real-visitor data for this page or this site yet)`,
    field,
    lab,
  };
}

/**
 * Measure one URL now. Never throws — every failure is a null.
 *
 * The measurement half only. Deciding WHETHER to measure, how long to wait, and
 * what to serve meanwhile belongs to the durable cache, so that policy lives in
 * one place instead of being re-argued at each call site.
 */
export async function measureUrl(url, strategy = "mobile") {
  const key = process.env.PAGESPEED_API_KEY;
  if (!key || !isWebUrl(url)) return null;
  return runPageSpeed(url, key, strategy);
}

/** The PSI request itself. Never throws — every failure is a null. */
async function runPageSpeed(url, key, strategy = "mobile") {
  const params = new URLSearchParams({ url, strategy, category: "PERFORMANCE", key });
  try {
    const res = await fetch(`${PSI_URL}?${params}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const payload = await res.json();
    if (!res.ok || payload?.error) {
      dogfoodLog(`[BLOT DOGFOOD] pagespeed: ${url} failed — ${payload?.error?.message || res.status}`);
      return null;
    }
    const speed = readPageSpeed(url, payload, strategy);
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
