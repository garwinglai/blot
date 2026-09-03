/**
 * A Facebook page name, made fit to print as a company name.
 *
 * ⚠️ A REAL RUN PUT "madgicx.com" ON THE PAGE THREE TIMES. Advertisers name
 * their page after their domain often enough that it is not an edge case, and
 * the report then reads like a scraper's output rather than a document somebody
 * wrote: "madgicx.com · found by 'Meta ad automation platform'". The company is
 * Madgicx. Meta publishes no display name separate from the page name, so the
 * only place to fix it is here.
 *
 * ⚠️ PURE, AND CONSERVATIVE BY DESIGN. Getting this wrong renames a real
 * competitor, which is worse than leaving a domain on screen — so it only fires
 * on names that are ENTIRELY a hostname and nothing else. "Mr. Paid Social"
 * stays exactly as it is, and so does "Bounce.co Party Rentals".
 */

/**
 * Suffixes that are the public-registry part of a hostname rather than a name.
 *
 * ⚠️ MULTI-LABEL SUFFIXES ARE THE REASON THIS IS A LIST AND NOT A SPLIT ON THE
 * LAST DOT. `shop.example.co.uk` has to yield "Example", and taking the
 * second-to-last label yields "Co".
 */
const PUBLIC_SUFFIXES = [
  "co.uk", "com.au", "co.nz", "co.za", "com.br", "com.mx", "co.in", "co.jp",
];

/** Labels that carry no identity, so the name lives one label deeper. */
const SUBDOMAIN_NOISE = new Set(["www", "shop", "store", "get", "try", "go", "app", "my", "the"]);

/**
 * ⚠️ ONLY WHEN THE WHOLE NAME IS A HOSTNAME. A single trailing dot-something is
 * not enough on its own — "Ben & Jerry's Inc." must not match — so the test is
 * that the entire string is hostname-shaped: labels of letters, digits and
 * hyphens, no spaces, and a known-shaped ending.
 */
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Words that stay lowercase mid-name, so "bounce house of atl" reads right. */
const MINOR = new Set(["of", "and", "the", "for", "at", "in", "on", "to", "by"]);

/** Title case that leaves an already-capitalised word alone. */
function titleCase(label) {
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word, i) => (i > 0 && MINOR.has(word)
      ? word
      : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

/**
 * The company name to print for a page.
 *
 * @param {string} pageName — the page name exactly as Meta publishes it
 * @returns {string} the same string, or the brand label pulled out of a hostname
 */
export function brandDisplayName(pageName) {
  const raw = typeof pageName === "string" ? pageName.trim() : "";
  if (!raw) return raw;

  const lower = raw.toLowerCase();
  if (!HOSTNAME.test(lower)) return raw;

  // Drop the registry suffix, longest match first so co.uk beats uk.
  const suffix = PUBLIC_SUFFIXES.find((s) => lower.endsWith(`.${s}`));
  let labels = (suffix ? lower.slice(0, -(suffix.length + 1)) : lower).split(".");
  if (!suffix) labels = labels.slice(0, -1);

  // Walk past leading noise, but never off the end: "shop.com" is "Shop".
  while (labels.length > 1 && SUBDOMAIN_NOISE.has(labels[0])) labels = labels.slice(1);

  const label = labels[labels.length - 1];
  /**
   * ⚠️ NOTHING LEFT MEANS KEEP THE ORIGINAL. A name that reduces to an empty
   * string or a bare number is not a better label than the domain it came
   * from, and printing "" would silently blank a competitor's row.
   */
  if (!label || /^\d+$/.test(label)) return raw;

  return titleCase(label);
}
