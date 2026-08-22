/**
 * Turning a user-typed website into something an admin can safely click.
 *
 * The value is whatever someone entered at step 1 of onboarding, so it is
 * untrusted input being rendered into an href in a page we click through with
 * an admin session. Anything that isn't plain http(s) is refused rather than
 * linked.
 */

/** A safe absolute href, or null if it isn't one. */
export function normalizeUrl(raw) {
  if (!raw || typeof raw !== "string") return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // A bare "homitage.com" has no scheme and would otherwise resolve as a path
  // relative to /admin. Only add https when there's no scheme at all — adding
  // it blindly would mask a javascript: payload as https://javascript:...
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  let parsed;
  try {
    parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
}

/** The domain (and path, when there is one) — the scheme and www are noise. */
export function displayHost(raw) {
  const href = normalizeUrl(raw);
  if (!href) return null;

  const { hostname, pathname } = new URL(href);
  const path = pathname === "/" ? "" : pathname.replace(/\/$/, "");
  return hostname.replace(/^www\./, "") + path;
}
