/**
 * The landing page: what the audit saw, plus the owner's own site copy.
 *
 * The audit is a vision read of the product's page, reused for 7 days. The scraped
 * pages are the owner's words with no summary in between, which makes them the safest
 * anchor for an angle or a hook. Speed uses Chrome's own thresholds. Pure.
 */
const MAX_PAGES = 3;
const MAX_PAGE_CHARS = 1500;

function speedLabel(speed) {
  const lcp = (r) => r?.field?.largest_contentful_paint_ms ?? r?.lab?.largest_contentful_paint_ms ?? null;
  const ms = lcp(speed?.paid) ?? lcp(speed?.direct);
  if (ms == null) return null;
  const verdict = ms <= 2500 ? "fast" : ms <= 4000 ? "slow" : "very slow";
  return `${verdict}: ${(ms / 1000).toFixed(1)}s to show the main content on a phone`;
}

function siteCopy(scrapedPages) {
  if (!Array.isArray(scrapedPages)) return [];
  return scrapedPages.slice(0, MAX_PAGES).map((p) => ({
    url: p?.url || null,
    title: p?.title || null,
    text: String(p?.markdown || p?.text || p?.content || "").slice(0, MAX_PAGE_CHARS),
  })).filter((p) => p.text);
}

export function buildPageSection({ url = null, audit = null, reused = false, scrapedPages = null } = {}) {
  const copy = siteCopy(scrapedPages);
  if (!url) return { read: false, url: null, reason: "no_url", site_copy: copy };
  if (!audit || audit.status !== "ok") {
    return { read: false, url, reason: audit?.error || "read_failed", site_copy: copy };
  }
  return {
    read: true,
    url: audit.url || url,
    reused,
    page_type: audit.page_type || null,
    verdict: audit.verdict || null,
    summary: audit.summary || null,
    working: (audit.working || []).slice(0, 4),
    findings: (audit.findings || []).slice(0, 5).map((f) => ({
      issue: f?.issue || f?.action || null,
      fix: f?.fix || null,
      severity: f?.severity || null,
    })).filter((f) => f.issue),
    promotion: audit.promotion || null,
    speed: speedLabel(audit.speed),
    site_copy: copy,
  };
}
