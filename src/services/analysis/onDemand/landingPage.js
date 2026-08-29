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

import { createHash } from "crypto";
import { getFirecrawlClient } from "@/services/firecrawl";
import { getCreative } from "@/services/meta/ads";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { detectPlatform } from "./detectPlatform";
import { readThirdPartyScripts } from "./thirdPartyScripts";
import { normalizeScrapedMarkdown } from "@/services/scraping/normalizeScrapedMarkdown";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { recordScrapeUsage } from "@/lib/billing/credits";
import { tileFullPageScreenshot, VIEWPORT_KEYS } from "./imageBytes";
import { DISMISS_ACTIONS, parseDismissed } from "./dismissOverlays";

// Funnel stages that happen ON the destination the click lands on — i.e. ones a page audit can
// explain. (Excludes `installs`: that's the app store, not a page we control.)
const LANDING_STAGES = new Set([
  "landing_page_views",
  "add_to_carts",
  "initiate_checkouts",
  "purchases",
  "leads",
]);
// The whole page, for any page a person would call a landing page. 8000 was cutting a normal
// Shopify product page at 38% — nomohaus.com's is 20,905 characters — and the back half is where
// shipping, returns, FAQs and reviews live. Every surface was therefore judging trust signals it
// had never been given, and reporting them absent with a confident fix.
//
// Text is the cheap half of a page read: 25k characters is ~6k tokens, against ~14k tokens for
// ONE visual read of the same page. A cap that saves 4k tokens and costs a false finding is the
// wrong trade.
const MAX_MARKDOWN_CHARS = 25000;
// How many DISTINCT destinations one analysis audits, and how far down the ranked leakers we
// walk to find them. Most campaigns run one or two pages, so the caps only bite on odd ones.
const MAX_DESTINATIONS = 3;
const MAX_ADS_SCANNED = 8;

// Moved to lib/utils/webUrl so a CLIENT form can validate against the same definition the server
// uses — this module pulls in Firecrawl, Meta, sharp and billing, so the browser cannot import it.
// Re-exported here because every existing caller (and its tests) reads them from this file.
export { isWebUrl, normalizeWebUrl };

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

/**
 * The page to read when NOTHING is leaking: wherever the money is going.
 *
 * ⚠️ THE AUDIT USED TO WAIT FOR A LEAK, WHICH MEANT IT ONLY EVER ARRIVED LATE. A
 * page is the half of the funnel Blot does not control and cannot see from Meta's
 * numbers, and by the time a stage grades badly enough to trigger a scrape the
 * owner has already paid for the diagnosis in wasted spend. An agency reads the
 * destination on day one, every time, because most page problems (a broken
 * promise, a buried CTA, a form that asks for eight fields) are visible before
 * any metric moves.
 *
 * Exactly ONE page, and only when there is no leak to chase — the ranked walk
 * above still owns the multi-page case. `proactive` rides along so the read is
 * framed as a check, not as an explanation for a leak that isn't there.
 */
export function proactiveCandidate(facts) {
  const top = [...(facts.ads || [])].sort((a, b) => (b.spend || 0) - (a.spend || 0))[0];
  return top ? [{ ...top, proactive: true }] : [];
}

// Params that identify WHO SENT the visitor, never WHAT THEY SEE. Meta appends these to
// practically every ad link, so leaving them in the dedupe key means the common case — several
// ads pointing at one product page with different UTMs — reads as several different pages.
const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|ttclid$|msclkid$|igshid$|_ga$|mc_[ce]id$|ref$|epik$|twclid$|li_fat_id$|dclid$|yclid$|wbraid$|gbraid$)/i;

// Dedupe key for "same page". A campaign routinely points several ads at one URL that differs
// only by tracking, a trailing slash or a hash, and auditing it twice burns a scrape plus a full
// set of image tiles to tell the analyzer the same thing twice.
//
// The rest of the query stays: ?variant= and ?color= genuinely change what a visitor lands on,
// and treating those as one page would hide a real mismatch between an ad and its destination.
export function destinationKey(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    // Sorted, so ?a=1&b=2 and ?b=2&a=1 are one page rather than two.
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !TRACKING_PARAMS.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const search = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join("&")}` : "";
    return `${u.protocol}//${u.host.toLowerCase()}${path}${search}`;
  } catch {
    return String(url);
  }
}

/**
 * The stage a PAGE can explain. Null on a proactive read: that ad's weakest step may
 * well be "clicks", which is an ad problem, not a page one, and passing it through
 * would have the prompt diagnose a leak on the wrong side of the click.
 */
const pageStage = (c) => (c.proactive ? null : c.funnel_graded?.weak_stage || null);

function marker(candidate, url, extra) {
  return {
    scrapeable: false,
    url: url || null,
    proactive: !!candidate.proactive,
    weak_stage: pageStage(candidate),
    ad_ref: candidate.ref || null,
    ad_name: candidate.name || null,
    ...extra,
  };
}

// Resolve one candidate ad's destination to a scraped page (or a marker saying why not).
async function resolveOne(accessToken, candidate, url, { fullTiles }) {
  try {
    // Only fetch what this page will actually be read at. The worst bleeder gets both devices;
    // a secondary destination is read on the phone's first screen alone, so scraping its desktop
    // render was a paid fetch that got discarded. Three destinations cost 4 scrapes now, not 6.
    const scraped = await scrapeLandingPage(url, { viewports: fullTiles ? ["mobile", "desktop"] : ["mobile"] });
    if (!scraped) return marker(candidate, url, { skipped_reason: "empty_scrape" });

    // Token budget: only the worst bleeder is worth a full read of BOTH viewports. Secondary
    // destinations keep their TEXT (which carries the offer and the copy) plus the phone's
    // first screen, because 3 pages x 14 tiles would dominate the analysis call for a second
    // opinion on a page that's leaking less money. Phone before desktop when something has to go.
    const cut = (cap, limit) =>
      cap?.tiles?.length
        ? {
          tiles: cap.tiles.slice(0, limit),
          // Truncated if WE cut it here, or if the tiler already had to cap it — either way the
          // model must know it isn't seeing the whole page before it calls something missing.
          tiles_truncated: cap.tiles.length > limit || !!cap.tiles_truncated,
        }
        : null;

    return {
      scrapeable: true,
      url,
      // No leak sent us here — this is the routine read of where the money lands.
      proactive: !!candidate.proactive,
      weak_stage: pageStage(candidate),
      ad_ref: candidate.ref || null,
      ad_name: candidate.name || null,
      markdown: scraped.markdown,
      markdown_truncated: scraped.markdown_truncated,
      screenshot_url: scraped.screenshot_url,
      viewports: fullTiles
        ? { mobile: cut(scraped.viewports?.mobile, Infinity), desktop: cut(scraped.viewports?.desktop, Infinity) }
        : { mobile: cut(scraped.viewports?.mobile, 1), desktop: null },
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
  const leaking = pickCandidates(facts);
  // Nothing leaking is not a reason to skip the page — it is the cheapest moment to
  // read it. Falls back to the single highest-spend destination.
  const candidates = leaking.length ? leaking : proactiveCandidate(facts);
  if (!candidates.length) {
    // Genuinely nothing to open: no ads on the campaign at all.
    dogfoodLog("[BLOT DOGFOOD] LP audit: no ads with a destination — nothing to audit");
    return [];
  }
  if (!leaking.length) dogfoodLog("[BLOT DOGFOOD] LP audit: no leak — reading the top-spend destination as a routine check");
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
        ? `[BLOT DOGFOOD] LP audit: read ${url} — `
          + `${Object.entries(resolved.viewports || {}).filter(([, v]) => v).map(([k, v]) => `${v.tiles.length} ${k}`).join(" + ") || "no"} section(s)`
          + `${fullTiles ? " (FULL page both viewports, worst bleeder)" : " (first screen only, secondary page)"}`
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
 * Scrape a URL to the page's text + tiled full-page screenshots of BOTH viewports — the shared
 * primitive behind the analyzer's resolveLandingPages, the plan-time destination check, and the
 * in-chat inspect_landing_page / inspect_website tools (DRY).
 *
 * Both viewports, because a page fails differently on each and Blot is asked about both. Phone is
 * where nearly every ad click lands, so it leads and gets the deeper read; desktop catches the
 * things a phone never shows you (a nav that collapses, a hero that eats the whole screen, a
 * two-column layout that puts the buy button off to the side).
 *
 * Returns { markdown, markdown_truncated, tiles, tiles_truncated, screenshot_url, viewports }
 * or null when nothing readable came back. `tiles`/`screenshot_url` are the MOBILE ones, kept flat
 * so every existing caller reads the money viewport without knowing this changed; `viewports`
 * carries both. Throws on a Firecrawl error so callers can distinguish a failure from an empty page.
 * Memoized for SCRAPE_TTL_MS — see the cache note above.
 */
export async function scrapeLandingPage(url, { viewports = VIEWPORT_KEYS, screenshots = true } = {}) {
  // The cache key carries the viewport set AND whether pictures were asked for: a caller that
  // asked for mobile text only must not be served to a later caller that needs desktop, or one
  // that needs to SEE the page. Built from VIEWPORT_KEYS order so it's stable regardless of the
  // order the caller listed them in.
  const wanted = VIEWPORT_KEYS.filter((v) => viewports.includes(v));
  const key = `${wanted.join("+")}|${screenshots ? "shot" : "text"}|${url}`;
  const hit = scrapeCache.get(key);
  if (hit && Date.now() - hit.at < SCRAPE_TTL_MS) return hit.promise;

  const promise = runScrape(url, wanted, screenshots);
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

// One viewport's capture. Returns null rather than throwing when only this half failed — a page
// Blot could read on a phone but not on a desktop is still worth reading.
async function captureViewport(client, url, viewport, screenshots = true) {
  const doc = await client.scrape(url, {
    // Text only when the caller isn't going to look at the page. The freshness probe in front of
    // the pre-launch check only needs to know whether the words changed, and rendering a full-page
    // screenshot for an answer nobody views is the slowest part of the fetch.
    // ⚠️ MARKUP ONLY ON THE VIEWPORT THAT IS THE SOURCE OF RECORD, AND ONLY FOR A REAL READ. It is
    // wanted for the platform fingerprint and the third-party list, both identical on both renders,
    // so asking for it twice would double the payload to learn the same facts. `onlyMainContent`
    // strips the chrome out of the markdown, and the chrome is where a platform names itself, so
    // the markdown cannot answer this no matter how it is parsed.
    //
    // ⚠️ rawHtml, NOT html — FIRECRAWL'S `html` HAS NO <script> TAGS AT ALL. It is the cleaned,
    // readability-processed document, and scripts are exactly what cleaning removes. Measured live
    // on nomohaus.com: `html` 244KB with 0 `<script src>` tags, `rawHtml` 924KB with 83. So the
    // third-party read shipped returning [] on every real page while its unit tests passed on
    // hand-written markup, and the failure was invisible — an empty list looks like a page that
    // simply loads nothing. The platform fingerprint survived only because it also matches CDN
    // hostnames in image and link tags, which cleaning keeps.
    formats: screenshots
      ? ["markdown", "rawHtml", { type: "screenshot", fullPage: true }]
      : ["markdown"],
    onlyMainContent: true,
    mobile: viewport === "mobile",
    // Dismiss the cookie wall before photographing the page — only when there IS a photograph to
    // take. A fixed banner is stitched into EVERY section of a full-page capture, so without this
    // Blot judges whether a page converts while looking at a privacy notice. See dismissOverlays.
    ...(screenshots ? { actions: DISMISS_ACTIONS } : {}),
    // Longer with the actions, which add ~4s of deliberate waiting for third-party consent
    // scripts to inject before there is anything to dismiss.
    timeout: screenshots ? 45000 : 20000,
  });
  const rawMarkdown = typeof doc?.markdown === "string" ? doc.markdown : null;
  const shotUrl = doc?.screenshot || null;
  const shot = shotUrl ? await tileFullPageScreenshot(shotUrl, viewport) : null;
  return {
    rawMarkdown,
    screenshot_url: shotUrl,
    tiles: shot?.tiles || [],
    tiles_truncated: !!shot?.truncated,
    dismissed: parseDismissed(doc),
    // What the page is built on, when its own markup says so. Null is a real answer and the callers
    // are built around it — see detectPlatform.
    platform: detectPlatform(doc?.rawHtml, doc?.metadata)?.platform || null,
    // Whose code it loads, from the same markup and the same fetch. The apps an owner installed are
    // the part of a slow page they can actually switch off — see thirdPartyScripts.
    third_party: readThirdPartyScripts(doc?.rawHtml, url),
    // Whether the server said this page EXISTS. A 404 still returns a perfectly readable page —
    // Shopify's "Page not found" screen has a header, a search box and product links — so without
    // the status every surface happily reviews a dead link as if it were the landing page, and
    // reports back on the store's 404 template. Observed live.
    http_status: doc?.metadata?.statusCode ?? null,
  };
}

async function runScrape(url, wanted, screenshots = true) {
  const client = getFirecrawlClient();
  // In PARALLEL: two captures of the same page cost two fetches either way, and running them back
  // to back would double the wait on a path that already blocks a chat turn.
  //
  // Only the viewports the caller will actually READ. Every capture is a paid scrape, and the
  // analyzer's secondary destinations use the phone's first screen and nothing else — fetching a
  // desktop render for them was buying an image that got thrown away.
  //
  // Mobile is required and desktop is best-effort. If the desktop half fails we still have the
  // viewport that carries the traffic, and losing the whole read over the secondary one would be
  // a straight downgrade on the thing that matters.
  const [mobile, desktop] = await Promise.all([
    wanted.includes("mobile") ? captureViewport(client, url, "mobile", screenshots) : Promise.resolve(null),
    wanted.includes("desktop")
      ? captureViewport(client, url, "desktop", screenshots).catch((err) => {
        console.warn("[landingPage] desktop capture failed, continuing on mobile:", err.message);
        return null;
      })
      : Promise.resolve(null),
  ]);

  // COGS. Firecrawl bills per PAGE and this function fetches two, so a landing-page
  // read is two page charges — the thing that was previously free. Charged against
  // the meter scope the caller opened, and only for the halves that came back (a
  // failed desktop capture is our problem, not the user's).
  //
  // AWAITED, not fire-and-forget. A detached promise here would be a coin flip on
  // serverless: the preview route returns its response immediately after this and
  // the instance can be frozen before an unawaited debit ever reaches Postgres —
  // which would leave exactly the unmetered scrape this code exists to stop. One
  // RPC against a fetch that just took seconds is not a latency question.
  // recordScrapeUsage cannot throw (debitScrape swallows its own errors).
  //
  // Charged once per FETCH, not per caller: scrapeLandingPage memoizes the promise,
  // so the three surfaces that can want the same page inside one turn share one
  // charge, exactly as they share one fetch.
  await recordScrapeUsage({ pages: 1 + (desktop ? 1 : 0), via: "landing_page" });

  // Same page, so the text is the same either way; mobile is the source of record and desktop
  // only fills in if the phone render came back with no text at all.
  const rawMarkdown = mobile?.rawMarkdown || desktop?.rawMarkdown || null;
  /**
   * ⚠️ NORMALISE HERE, BECAUSE THERE ARE TWO FRONT DOORS TO FIRECRAWL AND THE FIX
   * WAS ONLY ON ONE. services/scraping/firecrawl.js normalises what it returns;
   * this file holds the client directly, so everything it hands back was raw.
   *
   * The cost, live 2026-08-19 on blot.dev: the destination check reported the
   * pricing section was "showing placeholder text ($0012345678900123456789/month)"
   * and called it critical. The page is fine. That is a rolling-number component
   * drawing each digit as a hidden 0-9 strip, and the SAME false alarm was already
   * caught and fixed on 2026-08-15 — for the other door. Blot told its own owner
   * their site was broken, twice, four days apart.
   *
   * Trimmed before the cap so a run cut in half by MAX_MARKDOWN_CHARS cannot leave
   * a half-odometer the pattern no longer recognises.
   */
  const cleaned = rawMarkdown ? normalizeScrapedMarkdown(rawMarkdown) : null;
  const markdown = cleaned ? cleaned.slice(0, MAX_MARKDOWN_CHARS) : null;
  if (!markdown && !mobile?.tiles.length && !desktop?.tiles.length) return null;

  const viewportEntry = (cap) =>
    cap && (cap.tiles.length || cap.screenshot_url)
      ? { tiles: cap.tiles, tiles_truncated: cap.tiles_truncated, screenshot_url: cap.screenshot_url }
      : null;

  return {
    markdown,
    markdown_truncated: !!(rawMarkdown && rawMarkdown.length > MAX_MARKDOWN_CHARS),
    // The MOBILE capture, flat. Every caller that just wants "the page" gets the viewport the
    // money lands on without having to know there are two.
    tiles: mobile?.tiles || [],
    tiles_truncated: !!mobile?.tiles_truncated,
    // The raw capture, kept so the VIEWER can render the page as one continuous image instead of
    // the model's tiles. Just a string on an already-memoized result.
    screenshot_url: mobile?.screenshot_url || null,
    // A fingerprint of the page's TEXT.
    //
    // ⚠️⚠️ DO NOT USE THIS AS A "HAS THE PAGE CHANGED?" SIGNAL. It reads like one and it is not.
    // MEASURED on nomohaus.com 2026-08-29: two IDENTICAL full scrapes of an unchanged page, seconds
    // apart, produced DIFFERENT hashes — same markdown length, different bytes, because a
    // third-party embed loaded in one run and returned "ERR_BLOCKED_BY_CLIENT" in the other. A real
    // store's page text is not deterministic between reads: embeds, review widgets and consent
    // scripts all land in the markdown and all fail intermittently.
    //
    // ⚠️ AND THE TWO SCRAPE VARIANTS ARE NOT COMPARABLE TO EACH OTHER EITHER. Only the screenshot
    // variant runs DISMISS_ACTIONS, so a text-only scrape's markdown still contains the cookie
    // banner that a full scrape removed. A hash from one can never match a hash from the other.
    //
    // A build-time freshness probe was written on the assumption stated here, shipped, and made
    // every build report "the page changed" — killing reuse entirely. Removed the same hour. See
    // pageAuditStore's resolvePageAudit for the full write-up before trying again.
    //
    // What it IS good for: a cheap equality check between two captures taken THE SAME WAY, where a
    // difference is a hint worth investigating rather than a fact to act on. It also cannot see a
    // layout-only change, since moving the price above the fold leaves the text byte-identical.
    //
    // ⚠️ HASHED OFF THE FULL TEXT, NOT THE CAPPED COPY. `markdown` is truncated at
    // MAX_MARKDOWN_CHARS for the model's benefit; hashing that instead would make every edit past
    // the cap invisible to change detection — and the back of a page is exactly where shipping,
    // returns, FAQs and reviews live. The cap is a token budget, not a definition of the page.
    content_hash: cleaned ? createHash("sha256").update(cleaned).digest("hex").slice(0, 32) : null,
    // What stood between Blot and the page. The model is TOLD about this rather than left to
    // review a page state no visitor reaches: an email popup covering the hero is a real thing an
    // ad strategist should raise, and removing it silently would mean Blot never mentions it.
    dismissed: [...new Set([...(mobile?.dismissed || []), ...(desktop?.dismissed || [])])],
    // What the server said about this address. Mobile is the source of record; desktop only
    // answers when the phone capture never reported one.
    http_status: mobile?.http_status ?? desktop?.http_status ?? null,
    // ⚠️ NULL IS A REAL ANSWER HERE AND CALLERS MUST KEEP IT. What a page is built on decides
    // whether "lazy-load your images" is a theme toggle or a developer ticket, and naming the wrong
    // stack is worse than admitting we cannot tell — see detectPlatform.
    platform: mobile?.platform ?? desktop?.platform ?? null,
    // ⚠️ THE UNION, NOT THE PHONE'S. Plenty of tools load on one viewport and not the other — chat
    // widgets and popups routinely skip mobile — and a tool that only runs on desktop is still a
    // tool the owner installed and can switch off. Taking mobile alone would quietly hide them.
    third_party: [...new Set([...(mobile?.third_party || []), ...(desktop?.third_party || [])])],
    viewports: {
      mobile: viewportEntry(mobile),
      desktop: viewportEntry(desktop),
    },
  };
}

/**
 * Did this address actually resolve to a page?
 *
 * A dead link is not a bad landing page, it is a different problem with a different fix, and the
 * two are indistinguishable from the text alone: a Shopify 404 renders a full page with the store
 * header, a search box and product links, so a page read of one comes back with confident findings
 * about a template no customer was ever meant to convert on.
 *
 * Unknown status counts as fine. Firecrawl does not always report one, and refusing to read a page
 * because we could not confirm it exists would break the common case to guard the rare one.
 */
export function isDeadPage(scraped) {
  const status = scraped?.http_status;
  return typeof status === "number" && status >= 400;
}
