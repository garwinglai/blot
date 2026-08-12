/**
 * The website URL a visitor types into the landing-page hero, carried across the
 * signup round trip so onboarding step 1 opens already answered.
 *
 * A cookie, not sessionStorage: email signup finishes in whatever tab the
 * confirmation link opens, and sessionStorage doesn't cross that. Same trick the
 * referral link uses (see ReferralCapture). One day is long enough to cover a
 * confirmation email read later that evening, short enough that a stale URL
 * never surfaces in a flow the user has forgotten starting.
 */
const COOKIE = "blot_pending_site";
const MAX_AGE_SECONDS = 60 * 60 * 24;

/**
 * Turns what someone typed into a URL we can fetch, or null if it isn't one.
 * Requires a dot in the host: "my store" and "asdf" both parse as valid URLs
 * once prefixed, and neither is a website.
 */
export function normalizeWebsiteUrl(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(full);
    if (!parsed.hostname.includes(".")) return null;
    if (parsed.hostname.startsWith(".") || parsed.hostname.endsWith(".")) return null;
    return full;
  } catch {
    return null;
  }
}

export function setPendingWebsite(url) {
  if (typeof document === "undefined" || !url) return;
  document.cookie = `${COOKIE}=${encodeURIComponent(url)}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`;
}

export function clearPendingWebsite() {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/**
 * Reads the pending URL and clears it in one move. Read-once on purpose: the
 * hand-off happens the first time onboarding loads, and a URL left behind would
 * re-answer step 1 every time the user navigated back to it.
 */
export function takePendingWebsite() {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`));
  if (!match) return null;
  clearPendingWebsite();
  try {
    return normalizeWebsiteUrl(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}
