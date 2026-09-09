/**
 * The cookie contract behind "open this user's account from admin".
 *
 * Dependency-free on purpose: middleware (edge runtime), the API routes, and
 * the banner component all read these, and a second definition of which cookie
 * means what is exactly how a read-only session quietly stops being read-only.
 */

/**
 * The admin's own session, parked while they're inside someone else's account.
 * httpOnly — page JS must never be able to read an admin refresh token — and it
 * doubles as the flag middleware trusts, precisely because JS cannot forge or
 * delete it.
 */
export const STASH_COOKIE = "blot_admin_stash";

/**
 * Who is being viewed and until when. Readable by JS so the banner renders
 * without a server round-trip. Display and expiry only; never a permission.
 */
export const FLAG_COOKIE = "blot_viewing_user";

/**
 * A visit expires on its own. Without this, closing the tab mid-visit leaves
 * the admin's browser signed in as the user indefinitely — they'd reopen Blot
 * days later inside someone else's account and not immediately know it.
 */
export const MAX_MINUTES = 60;

const toUrlSafe = (s) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrlSafe = (s) => s.replace(/-/g, "+").replace(/_/g, "/");

/** JSON to base64url. encodeURIComponent first, so a non-ASCII name survives btoa. */
export function encodeCookie(value) {
  return toUrlSafe(btoa(encodeURIComponent(JSON.stringify(value))));
}

/** Inverse of encodeCookie. Returns null on anything malformed — never throws. */
export function decodeCookie(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(atob(fromUrlSafe(raw))));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The visit, read from `document.cookie` in the browser. Null on the server, so
 * it is safe to call during a render — it just answers "not yet" until mount.
 *
 * ⚠️ THE JS-READABLE FLAG, WHICH IS THE WEAK ONE ON PURPOSE. A page script can
 * delete what it can read, so this must never be what ENFORCES read-only —
 * guardVisit does that from the httpOnly stash, in middleware. This is for the
 * two surfaces that only need to LOOK different during a visit: the admin bar,
 * and the welcome tutorial, which must not lock an admin into someone else's
 * onboarding or try to write progress the guard will refuse anyway.
 */
export function readVisitFromDocument() {
  if (typeof document === "undefined") return null;
  const prefix = `${FLAG_COOKIE}=`;
  const raw = document.cookie.split("; ").find((c) => c.startsWith(prefix));
  return decodeCookie(raw?.slice(prefix.length));
}

/**
 * The visit described by the request's cookies, or null. `expired` is reported
 * rather than treated as "not impersonating": a lapsed visit still holds the
 * user's session in the browser and has to be actively unwound, not ignored.
 */
export function readVisit(cookieStore) {
  const visit = decodeCookie(cookieStore.get(FLAG_COOKIE)?.value);
  if (!visit?.email) return null;
  return { ...visit, expired: !visit.exp || Date.now() > visit.exp };
}

export const cookieOptions = (httpOnly) => ({
  httpOnly,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: MAX_MINUTES * 60,
});

/** Clear both cookies on a response. Same options, so the browser matches them. */
export function clearVisitCookies(response) {
  for (const name of [STASH_COOKIE, FLAG_COOKIE]) {
    response.cookies.set(name, "", { ...cookieOptions(name === STASH_COOKIE), maxAge: 0 });
  }
}
