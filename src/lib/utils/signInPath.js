/**
 * Builds the URL that sends a signed-out visitor to the sign-in surface.
 *
 * Sign-in lives on the landing page, so this is always "/" plus the context the
 * page needs: where the user was headed, and why they were bounced. `/home` and
 * "/" are the post-sign-in defaults, so they never ride along as a `next` — the
 * common expired-session bounce stays a clean "/".
 *
 * Shared by middleware (server bounce) and SessionWatcher (client bounce) so a
 * user gets the same URL whichever side notices the session is gone.
 *
 * @param {string} [target] - Path the user was trying to reach, including query.
 * @param {string} [error] - Error code the sign-in modal should explain.
 * @returns {string} A relative path, e.g. "/?next=/ads/123&error=session_expired".
 */
export function signInPath(target, error) {
  const params = new URLSearchParams();
  if (target && target !== "/home" && target !== "/") params.set("next", target);
  if (error) params.set("error", error);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}
