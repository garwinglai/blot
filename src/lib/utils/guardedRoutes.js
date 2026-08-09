/**
 * The page routes that require a signed-in user.
 *
 * Kept out of middleware.js so it can be unit tested directly, and dependency
 * free so the edge runtime can import it.
 */

export const GUARDED_PREFIXES = [
  "/admin",
  "/home",
  "/settings",
  "/documentation",
  "/brand",
  "/ads",
  "/onboarding",
  // /design-preview is the temporary Phase 5 plan-brief design preview surface;
  // remove from this list when /design-preview is deleted.
  "/design-preview",
];

/**
 * True when `pathname` is a guarded page route.
 *
 * Matches the prefix exactly or on a path-segment boundary, so `/adsomething`
 * is not treated as `/ads`. Unknown routes fall through to middleware's
 * catch-all redirect, so being strict here still fails closed.
 */
export const isGuarded = (pathname) =>
  GUARDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
