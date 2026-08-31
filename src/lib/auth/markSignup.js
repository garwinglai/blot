/**
 * Put the one-time signup marker on wherever a brand-new account is being sent.
 *
 * ⚠️ THIS IS THE META CONVERSION EVENT. Meta's Event Setup Tool can fire on a
 * URL but cannot read our database, and every button upstream of the auth
 * callback is a CLICK that can be abandoned: "Try Free" opens a form, "Continue
 * with Google" opens Google's consent screen. A URL-based conversion is only
 * trustworthy when the page is reachable ONLY AFTER the account exists, which is
 * what the caller's `isNewUser` guard buys — it comes from the idempotent credit
 * grant, so this parameter appears exactly once in an account's lifetime.
 *
 * ⚠️ THE EVENTS MANAGER RULE MUST BE `URL contains signup=1`, NEVER A PATH. New
 * accounts land in three different places and the marker is the only thing all
 * three share:
 *   /home?welcome=1&signup=1   a claimed /start lead (most signups now)
 *   /onboarding?signup=1       a direct /signup with no lead behind it
 *   <next>?signup=1            anyone who arrived carrying a deep link
 * A rule naming a path counts one of those three and silently misses the rest.
 *
 * ⚠️ PARSED, NOT CONCATENATED. Those destinations already carry query strings
 * and may carry a fragment, so a tacked-on "?signup=1" produces a second
 * question mark on some and lands after the "#" on others — either way Meta's
 * rule reads a query string that does not contain what it is looking for.
 *
 * ⚠️ NOTHING MAY STRIP IT CLIENT SIDE. The rule fires on the page load that
 * carries it; WorkspaceContext deliberately removes `welcome` and leaves this.
 *
 * @param {string} destination a relative path, possibly with query and hash
 * @returns {string}
 */
export function markSignup(destination) {
  const url = new URL(destination, "https://placeholder.invalid");
  url.searchParams.set("signup", "1");
  return `${url.pathname}${url.search}${url.hash}`;
}
