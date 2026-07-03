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

export function landingAuditEnabled() {
  return process.env.LANDING_PAGE_AUDIT !== "0";
}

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

// The ad whose leak the page can explain: the ad bleeding the most MONEY at a landing-or-deeper
// step = spend × shortfall severity. Ranking on spend alone picks a high-spend WINNER whose worst
// relative step merely grazes the benchmark over the ad that's genuinely leaking at the page; the
// severity weight fixes that. Falls back to spend-only when shortfall is absent (older data/tests).
export function pickCandidate(facts) {
  const candidates = (facts.ads || []).filter((a) => {
    const ws = a.funnel_graded?.weak_stage;
    return ws && LANDING_STAGES.has(ws);
  });
  if (!candidates.length) return null;
  const score = (a) => (a.spend || 0) * (a.funnel_graded?.weak_shortfall || 1);
  return candidates.sort((a, b) => score(b) - score(a))[0];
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

/**
 * Resolve the landing-page context for this analysis, or null when there's no landing-stage
 * leak / the feature is off. Self-contained — picks the candidate from `facts` and resolves its
 * destination URL itself (one getCreative), so it runs in PARALLEL with creative enrichment
 * rather than waiting on it (and so it works even when the leaking ad isn't a top-spend pick).
 * Best-effort: any failure degrades to a non-scrapeable marker.
 */
export async function resolveLandingPage(accessToken, facts) {
  if (!landingAuditEnabled()) return null;
  const candidate = pickCandidate(facts);
  if (!candidate) return null;

  let url = candidate.linkUrl || null;
  if (!url && candidate.creativeId && accessToken) {
    const rich = await getCreative(accessToken, candidate.creativeId).catch(() => null);
    url = rich?.linkUrl || null;
  }
  if (!isWebUrl(url)) {
    return marker(candidate, url, { skipped_reason: url ? "not_a_web_page" : "no_destination_url" });
  }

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
    };
  } catch (err) {
    console.warn("[analyzer] landing-page scrape failed:", String(url).slice(0, 80), err.message);
    return marker(candidate, url, { skipped_reason: "scrape_error" });
  }
}

/**
 * Scrape a single URL to the page's text + a tiled full-page screenshot — the shared primitive
 * behind BOTH the analyzer's resolveLandingPage and the in-chat inspect_landing_page tool (DRY).
 * Returns { markdown, markdown_truncated, tiles, tiles_truncated } or null when nothing readable
 * came back. Throws on a Firecrawl error so callers can distinguish a failure from an empty page.
 */
export async function scrapeLandingPage(url) {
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
