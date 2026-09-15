/**
 * The landing page: what the audit saw, plus the owner's own site copy.
 *
 * The audit is a vision read of the product's page, reused for 7 days. The scraped
 * pages are the owner's words with no summary in between, which makes them the safest
 * anchor for an angle or a hook. Speed uses Chrome's own thresholds. A read can take any
 * number on a page for the price (a demo's budget, a bundle), so a finding that names a
 * price other than the product's own is marked with the price on record. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
const MAX_PAGES = 3;
const MAX_PAGE_CHARS = 1500;
const AMOUNT = "\\$(\\d[\\d,]*(?:\\.\\d{2})?)";
const PRICE_SAID = new RegExp(`${AMOUNT}(?=\\s*(?:\\/\\s*(?:mo|month|yr|year)\\b|a month|per month|a year|per year))|\\b(?:price[sd]?|priced at|costs?|for just|for only)\\s+(?:is\\s+|of\\s+|at\\s+)?${AMOUNT}`, "gi");
const ANY_AMOUNT = new RegExp(`${AMOUNT}(?![\\d,])`, "g");
const dollars = (s) => Number(s.replace(/,/g, ""));

/** A price the text names that isn't the one on record. A finding that also names the record's price is comparing the two, so it stands. */
function priceNote(text, priceCents, currency) {
  if (!(priceCents > 0) || !text) return null;
  const record = priceCents / 100;
  const other = [...text.matchAll(PRICE_SAID)].map((m) => dollars(m[1] || m[2])).find((n) => n > 0 && n !== record);
  if (other == null || [...text.matchAll(ANY_AMOUNT)].some((m) => dollars(m[1]) === record)) return null;
  return `This names ${formatMoney(Math.round(other * 100), currency)}, but the product's price on record is ${formatMoney(priceCents, currency)}. Use the price on record.`;
}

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

export function buildPageSection({ url = null, audit = null, reused = false, scrapedPages = null, priceCents = null, currency = "USD" } = {}) {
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
    summary_price_note: priceNote(audit.summary, priceCents, currency),
    working: (audit.working || []).slice(0, 4),
    findings: (audit.findings || []).slice(0, 5).map((f) => ({
      issue: f?.issue || f?.action || null,
      fix: f?.fix || null,
      severity: f?.severity || null,
      price_note: priceNote([f?.issue || f?.action, f?.fix].filter(Boolean).join(" "), priceCents, currency),
    })).filter((f) => f.issue),
    promotion: audit.promotion || null,
    speed: speedLabel(audit.speed),
    site_copy: copy,
  };
}
