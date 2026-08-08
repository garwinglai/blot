/**
 * Landing-page audit — Phase 1. When a campaign leaks at a landing-or-deeper funnel stage,
 * scrape the worst-leaking ad's destination so Blot can SEE the page (offer, copy, CTA,
 * above-the-fold + full layout) and diagnose the leak instead of guessing at it.
 *
 * Best-effort and env-gated (LANDING_PAGE_AUDIT, default on). A page FIX is off-Meta, so the
 * analyzer routes it to an advisory (the owner acts; Blot can't change the page). When the
 * destination can't be read (lead form, app, in-app shop, or a scrape failure) we still return
 * a marker so the analyzer can advise a manual check rather than silently dropping the leak.
 */

import { getFirecrawlClient } from "@/services/firecrawl";
import { getCreative } from "@/services/meta/ads";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { tileFullPageScreenshot } from "./imageBytes";

// Funnel stages that happen ON the destination the click lands on — i.e. ones a page audit can
// explain. (Excludes `installs`: that's the app store, not a page we control.)
const LANDING_STAGES = new Set([
  "landing_page_views",
  "add_to_carts",
  "initiate_checkouts",
  "purchases",
  "leads",
]);
const MAX_MARKDOWN_CHARS = 8000;
// How many DISTINCT destinations one analysis audits, and how far down the ranked leakers we
// walk to find them. Most campaigns run one or two pages, so the caps only bite on odd ones.
const MAX_DESTINATIONS = 3;
const MAX_ADS_SCANNED = 8;

export function isWebUrl(u) {
  return typeof u === "string" && /^https?:\/\//i.test(u);
}

/**
 * Coerce a user- or model-supplied string into a scrapeable http(s) URL, or return it
 * unchanged when it plainly isn't one (so isWebUrl still rejects it). The common case this
 * fixes: someone pastes a bare domain ("nomohaus.com", "shop.com/products/x") with no
 * scheme — isWebUrl would reject it and we'd never even try to open the page. We prepend
 * https:// ONLY when the string looks like a domain (has a dot, no spaces) and carries no
 * scheme of its own; anything with a non-web scheme (myapp://, mailto:) is returned as-is
 * for isWebUrl to reject, and a bare word with no dot ("homepage") is left alone.
 */
export function normalizeWebUrl(u) {
  if (typeof u !== "string") return u;
  const s = u.trim();
  if (!s) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s; // some other scheme — not ours to open
  if (/\s/.test(s) || !s.includes(".")) return s; // not domain-shaped
  return `https://${s}`;
}

// The ads whose leak a page can explain, worst-bleeding first. "Worst" is MONEY lost at a
// landing-or-deeper step = spend × shortfall severity. Ranking on spend alone picks a high-spend
// WINNER whose worst relative step merely grazes the benchmark over the ad that's genuinely
// leaking at the page; the severity weight fixes that. Falls back to spend-only when shortfall
// is absent (older data/tests).
export function pickCandidates(facts) {
  const candidates = (facts.ads || []).filter((a) => {
    const ws = a.funnel_graded?.weak_stage;
    return ws && LANDING_STAGES.has(ws);
  });
  const score = (a) => (a.spend || 0) * (a.funnel_graded?.weak_shortfall || 1);
  return candidates.sort((a, b) => score(b) - score(a));
}

// The single worst bleeder. Kept as the narrow read of pickCandidates for callers/tests that
// only care about the top one.
export function pickCandidate(facts) {
  return pickCandidates(facts)[0] || null;
}

// Dedupe key for "same page". A campaign routinely points several ads at one URL that differs
// only by a tracking hash or a trailing slash, and auditing it twice burns a scrape + six image
// tiles to say the same thing. Query stays in the key: ?variant= genuinely changes the page.
export function destinationKey(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return String(url);
  }
}

function marker(candidate, url, extra) {
  return {
    scrapeable: false,
    url: url || null,
    weak_stage: candidate.funnel_graded?.weak_stage || null,
    ad_ref: candidate.ref || null,
    ad_name: candidate.name || null,
    ...extra,
  };
}

// Resolve one candidate ad's destination to a scraped page (or a marker saying why not).
async function resolveOne(accessToken, candidate, url, { fullTiles }) {
  try {
    const scraped = await scrapeLandingPage(url);
    if (!scraped) return marker(candidate, url, { skipped_reason: "empty_scrape" });
    return {
      scrapeable: true,
      url,
      weak_stage: candidate.funnel_graded?.weak_stage || null,
      ad_ref: candidate.ref || null,
      ad_name: candidate.name || null,
      ...scraped,
      // Token budget: only the worst bleeder is worth a full-page read. Secondary destinations
      // keep their TEXT (which carries the offer and the copy) plus the above-the-fold tile,
      // because 3 pages × 6 tiles of images would dominate the analysis call for a second
      // opinion on a page that's leaking less money.
      tiles: fullTiles ? scraped.tiles : scraped.tiles.slice(0, 1),
      // Truncated if WE cut it here, or if the screenshot tiler already had to cap it — either
      // way the model must know it isn't seeing the whole page before it calls something missing.
      tiles_truncated: fullTiles
        ? scraped.tiles_truncated
        : scraped.tiles.length > 1 || !!scraped.tiles_truncated,
    };
  } catch (err) {
    console.warn("[analyzer] landing-page scrape failed:", String(url).slice(0, 80), err.message);
    return marker(candidate, url, { skipped_reason: "scrape_error" });
  }
}

/**
 * Resolve the landing-page context for this analysis: an array of DISTINCT leaking destinations,
 * worst money-bleeder first, capped at MAX_DESTINATIONS. Empty when there's no landing-stage leak
 * or the feature is off.
 *
 * A campaign can point its ads at several pages (a product page, a collection, a quiz funnel), and
 * auditing only the single worst one leaves the others undiagnosed. We walk the ranked leakers,
 * resolve each destination (one getCreative when the ad's linkUrl isn't already on the facts), and
 * dedupe by destinationKey so N ads sharing one URL cost one scrape.
 *
 * Self-contained, so it runs in PARALLEL with creative enrichment rather than waiting on it.
 * Best-effort throughout: any single failure degrades to a marker instead of losing the analysis.
 */
export async function resolveLandingPages(accessToken, facts) {
  const candidates = pickCandidates(facts);
  if (!candidates.length) {
    // The common "nothing happened" case: no ad leaks where a page could explain it.
    dogfoodLog("[BLOT DOGFOOD] LP audit: no ad leaks at a landing-or-deeper stage — nothing to audit");
    return [];
  }
  dogfoodLog(
    `[BLOT DOGFOOD] LP audit: ${candidates.length} leaking ad(s), worst money-loss first:\n`
      + candidates
        .map(
          (a) =>
            `  - ${a.name || a.ref}: leaks at ${a.funnel_graded?.weak_stage}`
            + ` (spend $${Math.round(a.spend || 0)} × shortfall ${a.funnel_graded?.weak_shortfall ?? "n/a"})`
            + ` → ${a.linkUrl || "(url needs a getCreative fetch)"}`,
        )
        .join("\n"),
  );

  const seen = new Set();
  const picked = [];
  // Bounded walk: without a cap, a campaign where every ad leaks and none carries a linkUrl
  // would fire one getCreative per ad just to find 3 distinct pages.
  for (const candidate of candidates.slice(0, MAX_ADS_SCANNED)) {
    if (picked.length >= MAX_DESTINATIONS) break;

    let url = candidate.linkUrl || null;
    if (!url && candidate.creativeId && accessToken) {
      const rich = await getCreative(accessToken, candidate.creativeId).catch(() => null);
      url = rich?.linkUrl || null;
    }
    if (!isWebUrl(url)) {
      // Only worth reporting for the worst bleeder — an unreadable destination on a minor
      // leaker is noise, and the marker costs prompt space.
      if (!picked.length) {
        picked.push(marker(candidate, url, { skipped_reason: url ? "not_a_web_page" : "no_destination_url" }));
      }
      continue;
    }

    const key = destinationKey(url);
    if (seen.has(key)) {
      dogfoodLog(`[BLOT DOGFOOD] LP audit: ${candidate.name || candidate.ref} shares an already-audited page (${url}) — deduped`);
      continue;
    }
    seen.add(key);
    // The first page we can actually READ gets the full-page tiles — not merely the first entry,
    // which may be an unreadable-destination marker carrying no tiles at all.
    const fullTiles = !picked.some((p) => p.scrapeable);
    const resolved = await resolveOne(accessToken, candidate, url, { fullTiles });
    dogfoodLog(
      resolved.scrapeable
        ? `[BLOT DOGFOOD] LP audit: read ${url} — ${resolved.tiles.length} screenshot section(s)`
          + `${fullTiles ? " (FULL page, worst bleeder)" : " (above-the-fold only, secondary page)"}`
        : `[BLOT DOGFOOD] LP audit: could NOT read ${url} (${resolved.skipped_reason})`,
    );
    picked.push(resolved);
  }
  dogfoodLog(`[BLOT DOGFOOD] LP audit: fed ${picked.length} destination(s) to the analyzer`);
  return picked;
}

// Short-TTL scrape cache. Three callers can now want the SAME page inside one turn — the
// analyzer's audit, the plan-time destination check, and inspect_landing_page / inspect_website —
// and a Firecrawl fetch with a full-page screenshot is the expensive part of all three. We cache
// the in-flight PROMISE (not just the result) so concurrent callers share one fetch instead of
// racing three. A rejected scrape is evicted immediately: caching a failure for 10 minutes would
// turn one flaky fetch into a dead page for the rest of the turn.
const SCRAPE_TTL_MS = 10 * 60 * 1000;
const SCRAPE_CACHE_MAX = 20;
const scrapeCache = new Map();

// Test seam — the cache is module-level, so suites that assert on fetch counts need a reset.
export function clearScrapeCache() {
  scrapeCache.clear();
}

/**
 * Scrape a single URL to the page's text + a tiled full-page screenshot — the shared primitive
 * behind the analyzer's resolveLandingPage, the plan-time destination check, and the in-chat
 * inspect_landing_page / inspect_website tools (DRY). Returns
 * { markdown, markdown_truncated, tiles, tiles_truncated } or null when nothing readable came
 * back. Throws on a Firecrawl error so callers can distinguish a failure from an empty page.
 * Memoized for SCRAPE_TTL_MS — see the cache note above.
 */
export async function scrapeLandingPage(url) {
  const key = String(url);
  const hit = scrapeCache.get(key);
  if (hit && Date.now() - hit.at < SCRAPE_TTL_MS) return hit.promise;

  const promise = runScrape(url);
  scrapeCache.set(key, { at: Date.now(), promise });
  promise.catch(() => {
    // Only evict OUR entry — a later caller may already have replaced it.
    if (scrapeCache.get(key)?.promise === promise) scrapeCache.delete(key);
  });
  // FIFO trim. Map iterates in insertion order, so the first key is the oldest.
  if (scrapeCache.size > SCRAPE_CACHE_MAX) {
    const oldest = scrapeCache.keys().next().value;
    if (oldest !== key) scrapeCache.delete(oldest);
  }
  return promise;
}

async function runScrape(url) {
  const client = getFirecrawlClient();
  const doc = await client.scrape(url, {
    formats: ["markdown", { type: "screenshot", fullPage: true }],
    onlyMainContent: true,
    timeout: 20000,
  });
  const rawMarkdown = typeof doc?.markdown === "string" ? doc.markdown : null;
  const markdown = rawMarkdown ? rawMarkdown.slice(0, MAX_MARKDOWN_CHARS) : null;
  const shotUrl = doc?.screenshot || null;
  const shot = shotUrl ? await tileFullPageScreenshot(shotUrl) : null;
  if (!markdown && !shot?.tiles?.length) return null;
  return {
    markdown,
    markdown_truncated: !!(rawMarkdown && rawMarkdown.length > MAX_MARKDOWN_CHARS),
    tiles: shot?.tiles || [],
    tiles_truncated: !!shot?.truncated,
  };
}
