/**
 * Detect whether a Shopify order originated from Meta-sourced traffic.
 *
 * Checks (in order):
 *   1. landing_site / referring_site host match against META_DOMAINS
 *   2. fbclid present in landing_site URL params (Facebook click ID)
 *   3. landing_site UTM params: utm_source = facebook | instagram | meta
 *   4. note_attributes (Shopify's UTM-capture mechanism) — utm_source value
 *
 * Conservative on purpose. False positives dilute attribution quality on the
 * cascade (we'd over-count Meta as the source); false negatives just shrink
 * the Meta-attributed sample and the cascade falls through to shopify_all.
 *
 * QA NOTE — Shopify dev/partner stores often DO NOT capture conversion
 * attribution (landing_site / referring_site / note_attributes stay empty)
 * even when an order is placed via a UTM-tagged URL through the storefront.
 * This is a Shopify-side limitation on dev plans, not a bug in this detector.
 * To verify the Meta-attributed path on a dev store, write note_attributes
 * directly to an order via the Admin API (requires write_orders scope) or
 * UPDATE business_economics.aov_breakdown manually for a UI smoke test.
 * Production stores capture these fields reliably.
 *
 * @param {Object} order - Shopify order shape
 * @returns {boolean}
 */

const META_DOMAINS = [
  "facebook.com",
  "instagram.com",
  "fb.me",
  "l.facebook.com",
  "lm.facebook.com",
  "m.facebook.com",
];

const META_UTM_VALUES = new Set(["facebook", "instagram", "meta", "fb", "ig"]);

/** Parse a URL safely. Returns null on any failure (relative paths, bad input). */
function safeParseUrl(value) {
  if (!value || typeof value !== "string") return null;
  try {
    // Shopify usually stores absolute URLs; if a relative path slips in we
    // can't extract a host so we fall back to a placeholder origin to read
    // query params only.
    if (value.startsWith("/")) return new URL(value, "https://placeholder.invalid");
    return new URL(value);
  } catch {
    return null;
  }
}

/** Match a hostname against the META_DOMAINS list (exact or subdomain). */
function isMetaHost(hostname) {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return META_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

/** Check landing_site / referring_site URL for any Meta signal. */
function urlHasMetaSignal(rawUrl) {
  const url = safeParseUrl(rawUrl);
  if (!url) return false;

  // Host match (referring_site = Facebook redirect)
  if (isMetaHost(url.hostname)) return true;

  // fbclid is a strong signal — only Facebook ad clicks set it
  if (url.searchParams.has("fbclid")) return true;

  // utm_source on the landing URL
  const utmSource = url.searchParams.get("utm_source");
  if (utmSource && META_UTM_VALUES.has(utmSource.toLowerCase())) return true;

  return false;
}

export function isMetaAttributedOrder(order) {
  if (!order || typeof order !== "object") return false;

  if (urlHasMetaSignal(order.landing_site)) return true;
  if (urlHasMetaSignal(order.referring_site)) return true;

  // note_attributes: array of { name, value } pairs Shopify captures from
  // landing-page tracking scripts. utm_source is the canonical key.
  if (Array.isArray(order.note_attributes)) {
    for (const attr of order.note_attributes) {
      if (!attr || typeof attr !== "object") continue;
      const name = String(attr.name || "").toLowerCase();
      const value = String(attr.value || "").toLowerCase();
      if (name === "utm_source" && META_UTM_VALUES.has(value)) return true;
      if (name === "fbclid" && value) return true;
    }
  }

  return false;
}
