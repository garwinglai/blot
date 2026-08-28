/**
 * Whose code the page loads, taken from the page's own markup.
 *
 * ⚠️ THE FIX FOR A SLOW PAGE IS ALMOST ALWAYS AN APP, AND NOTHING TOLD BLOT WHICH APPS. Google's
 * audits name files — `theme.abc123.js`, "reduce unused JavaScript" — and on Shopify, Wix or a
 * funnel builder the owner cannot open any of them. What they CAN do is remove or delay a thing they
 * installed. So the read had a measured cause it could describe and no way to name anything the
 * owner has a button for, and "your page loads scripts it never uses" was as far as it could get.
 *
 * ⚠️ NO LIST OF VENDORS, AND NO MAPPING FROM VENDOR TO FIX. Both were tempting and both are the same
 * mistake: a hardcoded table is a guess about which businesses Blot serves, it rots the day a vendor
 * renames, and it silently answers "unknown" for every tool not on it. The domain a script is served
 * from IS its name — `klaviyo.com`, `gorgias.chat`, `junip.co` — so this reports the domains and
 * stops. The model knows what those companies do, and what it does not know it can say it does not
 * know. Facts up, judgment to the model.
 *
 * ⚠️ FREE, AND AVAILABLE WHEN PAGESPEED IS NOT. The markup is already fetched for the platform
 * fingerprint, so this is a regex over bytes we have paid for. It matters because Google's run is
 * the half that times out — four of five calls in one live session — and the scripts on the page are
 * still the scripts on the page whether or not Lighthouse finished.
 *
 * What this is NOT: a measurement. It says what is loaded, never what it costs. The milliseconds
 * only ever come from Google.
 */

/** `<script src=…>`, single or double quoted, in source order. */
const SCRIPT_SRC = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;

/**
 * ⚠️ "LAST TWO LABELS" COLLAPSES EVERY BRITISH VENDOR INTO `co.uk`. Two unrelated tools would merge
 * into one meaningless entry and the owner would be told about a company called "co.uk". This is a
 * list about DNS, not about vendors — it does not grow when the ad-tech market does, which is the
 * whole distinction from the lookup table this file refuses to have.
 */
const TWO_PART_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "co.jp", "co.nz", "co.za", "co.in",
  "com.au", "com.br", "com.mx", "com.sg", "com.tr", "net.au", "org.au",
]);

/**
 * Enough to see the shape of what is installed. Beyond this it is a network log, not a finding.
 *
 * ⚠️ RAISED FROM 12 BECAUSE THE SORT FAVOURS PLUMBING. Ordering by file count rewards whoever serves
 * the most files, and that is infrastructure: on nomohaus.com `cloudflare.com`, `cloudfront.net`,
 * `jsdelivr.net` and `ds-cdn.com` took four of the twelve slots, none of them anything the owner
 * chose or can switch off — while `juniphq.com`, the review platform doing real conversion work on
 * the page, landed twelfth and was one vendor away from being cut.
 *
 * Raising the cap rather than filtering the CDNs out, deliberately: a list of hosts to ignore is the
 * same hardcoded table this file exists to avoid, and it would be wrong the first time a business
 * serves something that matters from a CDN. The model can see that Cloudflare is not an app.
 */
const MAX_DOMAINS = 18;

/** The company, not the CDN box it happens to be served from. */
export function registrableDomain(host) {
  const clean = String(host || "").toLowerCase().replace(/^www\./, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length < 2) return clean || null;
  const lastTwo = parts.slice(-2).join(".");
  if (TWO_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) return parts.slice(-3).join(".");
  return lastTwo;
}

/**
 * @param {string|null} html     the page's raw markup
 * @param {string|null} pageUrl  the page's own address, so its own scripts are not "third party"
 * @returns {string[]} distinct domains, most-loaded first. Empty when the markup says nothing.
 */
export function readThirdPartyScripts(html, pageUrl = null) {
  const markup = String(html || "");
  if (!markup) return [];

  let own = null;
  try {
    own = registrableDomain(new URL(pageUrl).hostname);
  } catch {
    own = null;
  }

  const counts = new Map();
  for (const [, src] of markup.matchAll(SCRIPT_SRC)) {
    // Relative and inline sources are the site's own by definition, and a protocol-relative `//host`
    // is absolute — dropping it would miss scripts loaded the way most tag snippets still load them.
    if (!/^(https?:)?\/\//i.test(src)) continue;
    let domain = null;
    try {
      domain = registrableDomain(new URL(src.startsWith("//") ? `https:${src}` : src).hostname);
    } catch {
      continue;
    }
    if (!domain || domain === own) continue;
    counts.set(domain, (counts.get(domain) || 0) + 1);
  }

  // Most files first — a vendor loading six scripts is doing more to the page than one loading a
  // single tag. Alphabetical within a tie, so the same page produces the same list twice running.
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_DOMAINS)
    .map(([domain]) => domain);
}

/**
 * The fact, handed over as a fact.
 *
 * ⚠️ NO INSTRUCTION ABOUT WHAT TO DO WITH IT. The reflex is to append "so tell them to uninstall the
 * slow one" — which is a rule, and a wrong one about half the time: an email capture tool paying for
 * itself is not a finding, and a review widget above the fold may be the reason the page converts.
 * Only the model holds the page, the money and this list at the same time, so only the model can
 * weigh them. The one guard is the honest one: this says WHO, and never HOW MUCH.
 */
export function thirdPartyLine(domains) {
  if (!domains?.length) return "";
  return `## THIRD-PARTY CODE ON THE PAGE\nRead from the page's own markup: ${domains.join(", ")}. These are tools someone chose to install, so they are things the owner can turn off or delay — unlike the site's own files. This lists WHO, not what each costs; only the speed measurements above carry timings, and never assume a tool is slow because it is on this list.`;
}
