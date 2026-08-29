/**
 * Is this a web address, and what did the owner mean by it.
 *
 * Pure, dependency-free, and therefore importable from a CLIENT component — which is the reason it
 * lives here rather than in landingPage.js where it was born. That module pulls in Firecrawl, Meta,
 * sharp and the billing client, so a form that wants to validate a URL before posting it could not
 * touch it, and the alternative was a second, subtly different validator in the browser.
 *
 * A second validator is not a style problem. If the client is stricter than the server, "nomohaus.com"
 * is refused in the form and accepted by the API — the owner is told their working address is invalid.
 * If the client is looser, they get a spinner and a failure instead of a message. One definition.
 */

export function isWebUrl(u) {
  return typeof u === "string" && /^https?:\/\//i.test(u);
}

/**
 * Coerce a user- or model-supplied string into a scrapeable http(s) URL, or return it unchanged when
 * it plainly isn't one (so isWebUrl still rejects it). The common case this fixes: someone pastes a
 * bare domain ("nomohaus.com", "shop.com/products/x") with no scheme — isWebUrl would reject it and
 * we'd never even try to open the page. We prepend https:// ONLY when the string looks like a domain
 * (has a dot, no spaces) and carries no scheme of its own; anything with a non-web scheme (myapp://,
 * mailto:) is returned as-is for isWebUrl to reject, and a bare word with no dot ("homepage") is left
 * alone.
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

/**
 * Just the domain, for showing a page to its owner.
 *
 * ⚠️ THE HOST, NOT THE ADDRESS. A product URL runs to eighty characters of handle and tracking, and
 * printing it in a button or a report line wraps onto three rows to tell the owner something they
 * already know — it is their own site. The `www.` goes too: it is noise in every case and a
 * distinction in none. Falls back to string surgery so a half-typed address in a form still renders
 * as something rather than throwing.
 */
export function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./i, "");
  } catch {
    return String(url || "").replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0];
  }
}
