/**
 * What the page is built on, when the page says so plainly.
 *
 * ⚠️ THIS EXISTS SO ADVICE CAN BE FOLLOWED, NOT SO BLOT CAN SOUND CLEVER. Asked how to speed up a
 * page, Blot answered with HTML — because "lazy-load your below-fold images" is the only advice
 * available to something that does not know whether the owner has a theme setting, a checkbox, or a
 * codebase. The same fix is a two-minute toggle on Shopify and a developer ticket on a custom site,
 * and telling a Webflow user to edit theme.liquid is worse than saying nothing.
 *
 * ⚠️ A GUESS IS WORSE THAN A BLANK. Every signal here is something the platform PUTS in its own
 * markup — its CDN hostname, its generator tag, its build attributes — never an inference from how
 * the page looks. Unknown is a first-class answer and the callers are built around it: when Blot
 * does not know, it ASKS the owner instead of prescribing steps for a stack they are not on.
 *
 * ⚠️ ORDER IS LOAD-BEARING. A WordPress site with a Shopify buy button carries both fingerprints,
 * and a Shopify store with a WordPress blog carries both the other way. The list runs most specific
 * first, and a hosted-store signal beats a generic-CMS one, because the store is what the ad points
 * at and what the owner would be editing.
 */

/**
 * Each entry is a platform and the strings its own markup contains. Kept as plain substrings rather
 * than regexes: these are hostnames and attribute names, and a loose pattern here would put an
 * owner on the wrong instructions with full confidence.
 */
const SIGNATURES = [
  /**
   * ⚠️ THE PAGE BUILDERS COME FIRST, AND LEAVING THEM OUT WAS THE REAL GAP. The first list was
   * stores and site builders — which covers where a business's WEBSITE lives, and misses where its
   * PAID LANDING PAGES live. People who buy traffic for a living disproportionately run ClickFunnels,
   * Unbounce, Instapage, Leadpages, Kajabi and GoHighLevel, precisely because those tools exist for
   * this. Reading one of those as "unknown" sends the owner a developer instruction for a product
   * whose entire selling point is that it needs no developer.
   *
   * Ahead of the stores because a funnel page can be embedded in, or point at, a store — and the
   * builder is what the owner would actually be editing.
   */
  { platform: "ClickFunnels", label: "ClickFunnels", signals: ["clickfunnels.com", "cf-app.com", "myclickfunnels.com"] },
  { platform: "Unbounce", label: "Unbounce", signals: ["unbounce.com", "unbouncepages.com", "ub-content"] },
  { platform: "Instapage", label: "Instapage", signals: ["instapage.com", "instapagecdn.com", "instapageapp"] },
  { platform: "Leadpages", label: "Leadpages", signals: ["leadpages.co", "lpcdn.co", "leadpages.net"] },
  { platform: "Kajabi", label: "Kajabi", signals: ["kajabi-cdn.com", "kajabi.com", "kajabi-storefronts"] },
  { platform: "GoHighLevel", label: "GoHighLevel", signals: ["msgsndr.com", "leadconnectorhq.com", "gohighlevel"] },

  { platform: "Shopify", label: "Shopify", signals: ["cdn.shopify.com", "shopify.theme", "myshopify.com", "shopify-section"] },
  { platform: "Wix", label: "Wix", signals: ["static.wixstatic.com", "_wixcssimports", "wix-code", "parastorage.com"] },
  { platform: "Squarespace", label: "Squarespace", signals: ["static1.squarespace.com", "squarespace-cdn.com", "sqs-block"] },
  { platform: "Webflow", label: "Webflow", signals: ["data-wf-page", "data-wf-site", "assets.website-files.com", "cdn.prod.website-files.com"] },
  { platform: "Framer", label: "Framer", signals: ["framerusercontent.com", "__framer", "data-framer-name"] },
  { platform: "BigCommerce", label: "BigCommerce", signals: ["cdn11.bigcommerce.com", "bigcommerce.com/s-"] },
  { platform: "Big Cartel", label: "Big Cartel", signals: ["bigcartel.com", "assets.bigcartel.com"] },
  { platform: "Duda", label: "Duda", signals: ["dudamobile.com", "dudaone", "irp.cdn-website.com"] },
  { platform: "Wordpress", label: "WordPress", signals: ["/wp-content/", "/wp-includes/", "wp-json"] },
];

/** WooCommerce is WordPress plus a store, and the distinction changes where a setting lives. */
const WOO = ["woocommerce", "wc-block", "/plugins/woocommerce/"];

/**
 * @param {string|null} html      the page's raw markup
 * @param {Object|null} metadata  the scraper's parsed metadata, which often carries <meta generator>
 * @returns {{platform: string, label: string}|null} null when nothing said so — the honest answer
 */
export function detectPlatform(html, metadata = null) {
  const hay = String(html || "").toLowerCase();
  // The generator tag is the platform naming itself, so it is worth more than a CDN hostname an
  // asset could have been borrowed from. Checked first, and only against names we know.
  const generator = String(metadata?.generator || metadata?.["og:generator"] || "").toLowerCase();
  if (generator) {
    const named = SIGNATURES.find((s) => generator.includes(s.platform.toLowerCase()));
    if (named) return withWoo(named, hay);
  }
  if (!hay) return null;

  const hit = SIGNATURES.find((s) => s.signals.some((sig) => hay.includes(sig)));
  return hit ? withWoo(hit, hay) : null;
}

/** WordPress carrying a store is WooCommerce, which is a different set of settings screens. */
function withWoo(hit, hay) {
  if (hit.platform === "Wordpress" && WOO.some((w) => hay.includes(w))) {
    return { platform: "WooCommerce", label: "WooCommerce" };
  }
  return { platform: hit.platform, label: hit.label };
}

/**
 * The line handed to a model, or a short instruction when we do not know.
 *
 * ⚠️ THE UNKNOWN BRANCH DIFFERS BY SURFACE, AND CONFLATING THEM WAS A BUG. Chat is a conversation:
 * not knowing the stack is a question worth one turn, and the answer makes every later fix
 * actionable. A written report is one shot with nobody to answer — telling it to "ask" there would
 * produce a finding that asks the owner a question in a document, which is not a finding.
 *
 * So `canAsk` picks between them: chat asks, the report describes the OUTCOME and lets the owner
 * carry it to whoever runs their site. Neither one guesses, which is the whole point.
 */
export function platformLine(platform, { canAsk = true } = {}) {
  if (platform) {
    return `Built on ${platform}. Give fixes the way ${platform} does them — the setting or panel an owner opens — not code.`;
  }
  return canAsk
    ? "You do not know what this page is built on and cannot tell from a picture. ASK before giving a technical fix: a theme toggle and a code change are different jobs, and guessing wrong is worse than asking."
    : "You do not know what this page is built on, so give fixes as outcomes, not steps in a system they may not use.";
}
