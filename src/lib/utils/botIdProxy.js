/**
 * The path BotID's challenge and verification traffic travels on.
 *
 * `withBotId()` in next.config.mjs rewrites this prefix to Vercel's
 * bot-protection API, so everything under it is BotID's own traffic. None of it
 * is a page or an API route of ours, and none of it is ours to guard.
 *
 * ⚠️ MIDDLEWARE MUST LET THIS THROUGH UNTOUCHED, AND FOR A WHILE IT DID NOT.
 * middleware.js ends in a catch-all that redirects unknown routes to the landing
 * page, and these paths are unknown to it. The two script fetches survived by
 * accident — the static-asset hatch lets through anything containing a dot and
 * they end in `.js` — but every DOTLESS endpoint under the same prefix, which is
 * where the challenge is actually exchanged, answered 307 to `/`. The challenge
 * then never completes, no classification header is attached, and
 * `checkBotId()` calls real visitors bots: a 403 on `/api/onboarding/lead` that
 * stops onboarding at step one.
 *
 * ⚠️ IT CANNOT BE REPRODUCED LOCALLY. Local dev always reports `isBot: false`,
 * so a middleware change that swallows this prefix looks perfectly healthy right
 * up until it ships. Verify against a deployment, with a real browser rather
 * than curl.
 *
 * Kept out of middleware.js so it can be unit tested directly, and dependency
 * free so the edge runtime can import it.
 */

/**
 * ⚠️ COPIED FROM `botid`, WHICH DOES NOT EXPORT IT. Both halves of the package
 * hard-code this same prefix: `botid/next/config` builds its rewrites from it,
 * and `botid/client/core` fetches against it. A version bump that rotates the
 * prefix would leave middleware exempting an address nothing uses and quietly
 * restore the 403, so `__tests__/botIdProxy.test.js` reads the installed package
 * and fails when this string is no longer in it.
 */
export const BOTID_PROXY_PREFIX =
  "/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3";

/**
 * True when `pathname` belongs to BotID's proxy rather than to this app.
 *
 * Matches the prefix exactly or on a path-segment boundary, so a route that
 * merely starts with the same characters is still an unknown route.
 */
export const isBotIdProxy = (pathname) =>
  pathname === BOTID_PROXY_PREFIX || pathname.startsWith(`${BOTID_PROXY_PREFIX}/`);
