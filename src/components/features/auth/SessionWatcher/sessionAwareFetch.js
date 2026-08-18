/**
 * Wraps fetch so a 401 from our own API can be read as "the server says this
 * session is dead" and acted on.
 *
 * Kept free of React and of window so the decision it makes — bounce, or leave
 * the caller alone — is testable on its own. useApiSessionGuard supplies the
 * real dependencies.
 *
 * @param {Object} deps
 * @param {Function} deps.originalFetch  - the fetch being wrapped
 * @param {Function} deps.isOwnApiCall   - (input) => boolean
 * @param {Function} deps.getUser        - () => Promise<user|null>, the authority
 * @param {Function} deps.isDeliberate   - () => boolean, a sign-out already running
 * @param {Function} deps.onExpired      - () => void, run the bounce
 */
export function createSessionAwareFetch({
  originalFetch,
  isOwnApiCall,
  getUser,
  isDeliberate,
  onExpired,
}) {
  // One check at a time. A dead session usually 401s several parallel requests
  // at once, and each one asking Supabase separately would be a burst of
  // identical calls racing to run the same bounce.
  let checking = false;

  return async function sessionAwareFetch(...args) {
    const response = await originalFetch(...args);

    // A 401 is only a SUSPICION, never the verdict — routes also 401 on a lapsed
    // Meta or Shopify token, and bouncing those to sign-in would throw away the
    // user's work to fix a problem sign-in cannot fix.
    //
    // A sign-out in progress 401s whatever was still in flight too. Those are
    // expected, and the redirect it is already running says the right thing;
    // "your session expired" would not.
    if (
      response.status !== 401 ||
      checking ||
      isDeliberate() ||
      !isOwnApiCall(args[0])
    ) {
      // Handed back untouched — the body is the caller's to read.
      return response;
    }

    checking = true;
    try {
      if (await getUser()) {
        // Session is fine, so that 401 was about something else. Leave the
        // caller to surface its own error.
        checking = false;
      } else {
        onExpired();
      }
    } catch {
      // Couldn't reach Supabase to settle it. Staying put is the safe answer:
      // a network blip must never sign someone out mid-campaign.
      checking = false;
    }
    return response;
  };
}

/**
 * True only for calls to our own /api/ routes — the ones that carry the session
 * cookie and answer 401 when it stops working. Third-party 401s (and Supabase's
 * own auth endpoints, which is what keeps the check above from recursing) are
 * not ours to interpret.
 */
export function makeIsOwnApiCall(origin) {
  return (input) => {
    const url = typeof input === "string" ? input
      : input instanceof URL ? input.href
      : input?.url;
    if (!url) return false;
    try {
      const parsed = new URL(url, origin);
      return parsed.origin === origin && parsed.pathname.startsWith("/api/");
    } catch {
      return false;
    }
  };
}
