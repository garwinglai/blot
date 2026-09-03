/**
 * Read a business's own website for its social profiles. Free — a plain fetch,
 * no API. See extractSocials.js for what it costs in accuracy and why this beats
 * every paid alternative for TikTok and LinkedIn.
 */

import { extractSocials } from "./extractSocials";

/**
 * ⚠️ HOSTS WHOSE FOOTER BELONGS TO THE PLATFORM, NOT THE ADVERTISER.
 *
 * Caught live 2026-09-02: "Unparalleled Roofing, LLC" advertises straight to its
 * Thumbtack listing, so reading that page returned instagram `thumbtack` — a
 * real, working link to a company that is not the prospect. Every marketplace,
 * directory, link-in-bio and booking host has the same shape: their socials sit
 * in the footer of a page about somebody else's business.
 *
 * A small business advertising through a marketplace is common, so this is not
 * an edge case. We still keep the url; we just refuse to read socials off it.
 *
 * ⚠️ myshopify.com IS NOT HERE ON PURPOSE — that IS the merchant's own store.
 */
const THIRD_PARTY = [
  "thumbtack.com", "yelp.com", "angi.com", "angieslist.com", "homeadvisor.com",
  "porch.com", "houzz.com", "bark.com", "taskrabbit.com", "nextdoor.com",
  "amazon.com", "etsy.com", "ebay.com", "walmart.com", "target.com",
  "aliexpress.com", "temu.com", "wayfair.com",
  "linktr.ee", "beacons.ai", "bio.link", "linkin.bio", "milkshake.app", "stan.store",
  "facebook.com", "instagram.com", "m.me", "wa.me", "whatsapp.com", "messenger.com",
  "booksy.com", "vagaro.com", "mindbodyonline.com", "squareup.com", "square.site",
  "calendly.com", "typeform.com", "jotform.com", "forms.gle", "google.com",
  "doordash.com", "ubereats.com", "grubhub.com", "opentable.com", "resy.com",
  "zillow.com", "realtor.com", "redfin.com", "apartments.com",
  "eventbrite.com", "gofundme.com", "patreon.com", "substack.com",
];

/** Is this url a page about the business on somebody else's site? */
export function isThirdPartyHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return THIRD_PARTY.some((d) => host === d || host.endsWith(`.${d}`));
  } catch { return false; }
}

const TIMEOUT_MS = 12_000;
// A real browser UA. Plenty of sites serve a bot page or a 403 to a bare fetch,
// and this is the difference between ~50% and ~85% of pages coming back.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

async function getHtml(url) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (!type.includes("html")) throw new Error(`not html (${type})`);
  // Cap the read: a handful of sites stream tens of megabytes, and the footer
  // we want is never past the first couple.
  return (await res.text()).slice(0, 2_000_000);
}

/** The site root, for when a deep landing page has no footer. */
function rootOf(url) {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? null : `${u.protocol}//${u.host}/`;
  } catch { return null; }
}

/**
 * @param {string} websiteUrl — where their ad points
 * @returns {Promise<{instagram, tiktok, linkedin, ok: boolean, error?: string}>}
 */
export async function scrapeSocials(websiteUrl) {
  const empty = { instagram: null, tiktok: null, linkedin: null };
  if (!websiteUrl) return { ...empty, ok: false, error: "no website" };
  // Reading a marketplace listing would hand back the marketplace's own accounts.
  if (isThirdPartyHost(websiteUrl)) return { ...empty, ok: false, error: "third-party listing" };

  try {
    const found = extractSocials(await getHtml(websiteUrl));
    // ⚠️ A STRIPPED LANDING PAGE OFTEN HAS NO FOOTER. Ads point at /offer or
    // /lp-2, which carry the pixel and nothing else, while the homepage has the
    // full footer. One retry at the root is worth it — it is still free.
    if (!found.instagram && !found.tiktok && !found.linkedin) {
      const root = rootOf(websiteUrl);
      if (root) {
        try { return { ...extractSocials(await getHtml(root)), ok: true }; } catch { /* keep the first result */ }
      }
    }
    return { ...found, ok: true };
  } catch (err) {
    return { ...empty, ok: false, error: err?.message || "fetch failed" };
  }
}
