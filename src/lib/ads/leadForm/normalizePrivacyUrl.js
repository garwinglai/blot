/**
 * Normalize + validate a privacy-policy URL for a Meta Instant Form.
 *
 * Meta mandates a real privacy page before a lead form can run. Users paste the
 * link in every shape — "google.com/privacy", "www.site.com/privacy",
 * "https://site.com/privacy", sometimes with a stray leading "@" or trailing
 * space. Rather than reject and re-ask, we clean it up: add https:// when the
 * scheme is missing, lowercase the host, and confirm it points at a real domain
 * (and looks like an actual privacy page, not a bare homepage).
 *
 * Pure + client-safe (no server-only deps) so the editor can validate live and
 * the API can trust the same rule server-side.
 *
 * @param {string} raw
 * @returns {{ url: string|null, error: string|null }}
 *   url   — the cleaned https URL (null when it can't be salvaged)
 *   error — a plain-language reason the user can act on (null on success)
 */

// A hostname with at least one dot and a 2+ letter TLD (rejects "google",
// "privacy", "localhost"). Labels are 1–63 chars, letters/digits/hyphens.
const DOMAIN_RE = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export function normalizePrivacyUrl(raw) {
  const cleaned = String(raw || "").trim().replace(/^@+/, "").replace(/\s+/g, "");
  if (!cleaned) {
    return { url: null, error: "Add a link to your privacy policy. Meta needs one before your lead form can run." };
  }

  // Add https:// for bare domains/paths ("site.com/privacy"). Reject non-web
  // schemes outright (mailto:, ftp:) rather than silently rewriting them.
  let withScheme = cleaned;
  if (!/^https?:\/\//i.test(withScheme)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(withScheme)) {
      return { url: null, error: "That link needs to be a web address. Paste the https:// link to your privacy page." };
    }
    withScheme = `https://${withScheme}`;
  }

  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { url: null, error: "That doesn't look like a web address. Paste the full link to your privacy page, like https://yoursite.com/privacy." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!DOMAIN_RE.test(host)) {
    return { url: null, error: "That doesn't look like a real website. Double-check the address of your privacy page and try again." };
  }

  // Guard against a bare homepage being passed off as a privacy page — Meta
  // wants the actual policy. A real privacy link has a path (…/privacy,
  // …/legal/privacy-policy). Empty or "/" almost always means "I pasted my
  // homepage by mistake".
  const path = parsed.pathname.replace(/\/+$/, "");
  if (!path) {
    return { url: null, error: "Link the page that holds your privacy policy, not just your homepage — usually something like yoursite.com/privacy." };
  }

  parsed.protocol = "https:";
  parsed.hostname = host;
  return { url: parsed.toString(), error: null };
}
