/**
 * What counts as a filled-in application field.
 *
 * Pure and dependency-free, and therefore importable from a CLIENT component —
 * which is the entire reason it is a module rather than four functions at the top
 * of the route. Same reasoning as lib/utils/webUrl, and the same warning:
 *
 * ⚠️ A SECOND VALIDATOR IS NOT A STYLE PROBLEM. If the browser is stricter than
 * the server, someone's working phone number is refused in the form and would
 * have been accepted by the API, and they are told their real number is invalid.
 * If it is looser, they get a spinner and a failure instead of a message next to
 * the field. One definition, imported twice.
 *
 * The website rule is NOT here on purpose: it is isWebUrl/normalizeWebUrl from
 * lib/utils/webUrl, which already exists for exactly this and is already shared.
 * The route adds an SSRF check on top, which is a server concern the form has no
 * business knowing about.
 */

/**
 * A name. Present, not an essay, and not a URL.
 *
 * The URL check is the only surprising rule and it earns its place: a link in a
 * name field is the single most common thing an unsophisticated spam script puts
 * there, and no real person's first name contains "http".
 */
export const validName = (v) =>
  typeof v === "string" && v.trim().length > 0 && v.trim().length <= 80 && !/https?:\/\//i.test(v);

/**
 * Permissive on purpose, and the same rule /api/onboarding/lead uses. A strict
 * pattern rejects addresses that work (plus-tags, new TLDs, unicode locals), and
 * the only thing we do with this is write to it later. The address proves itself
 * the first time we send.
 */
export const validEmail = (v) =>
  typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.length <= 320;

/**
 * Ten digits or more, and that is the entire test.
 *
 * ⚠️ DELIBERATELY NOT A FORMAT CHECK. This is a US-only offer so a real number
 * has ten digits, but people write them with dots, dashes, brackets, a leading +1
 * or an extension on the end, and every one of those is a number somebody can
 * dial. A regex that insists on one shape rejects a real applicant in order to
 * keep the column tidy, which is a bad trade on a form we are paying to send
 * people to. Fifteen is the E.164 ceiling and only exists to catch a pasted essay.
 */
export const validPhone = (v) => {
  if (typeof v !== "string") return false;
  const digits = v.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
};

/**
 * The utm_* / fbclid keys worth keeping off the URL.
 *
 * ⚠️ AN ALLOWLIST, BECAUSE THE VALUE LANDS IN A JSONB COLUMN. This is read from
 * the browser's own query string and posted back, so without a fixed key set and
 * a length cap, a public form is a way to write arbitrary JSON into our database.
 * The route re-applies exactly this on the way in and does not trust what arrives.
 */
export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "ref",
];

/** Pull the attribution keys out of a query string. Shared so both sides clamp identically. */
export function readAttribution(search) {
  const out = {};
  try {
    const params = new URLSearchParams(search || "");
    for (const key of ATTRIBUTION_KEYS) {
      const value = params.get(key);
      if (value && value.trim()) out[key] = value.trim().slice(0, 200);
    }
  } catch {
    // A malformed query string is not a reason to lose an application.
  }
  return out;
}
