/**
 * The one credential in the pre-signup onboarding flow.
 *
 * A visitor at /start has no account, so there is no session to identify them
 * by. What they have instead is a random token in an httpOnly cookie, which
 * grants exactly one thing: read and write on their own `onboarding_leads` row.
 *
 * ⚠️ httpOnly, AND THAT IS NOT DECORATION. The row behind this token holds an
 * email address and, shortly, a paid-for read of someone's website. A token in
 * localStorage or a JS-readable cookie is one XSS on the marketing site away
 * from being readable by a script; a token the browser will only ever attach to
 * our own requests is not. Nothing on the client needs to see it — every read
 * goes through a server route that has the cookie anyway.
 *
 * ⚠️ NEVER IN A URL. Not as a query param, not in a redirect, not in a link we
 * email. URLs land in browser history, in `Referer` headers on every outbound
 * click, and in server logs. The cookie survives the OAuth round trip and the
 * email-confirmation hop on its own (SameSite=Lax sends it on top-level
 * navigations back to us), which is exactly the journey `blot_pending_site`
 * already makes for the landing page's URL hand-off.
 */

import { createHash, randomBytes } from "crypto";

export const LEAD_COOKIE = "blot_lead";

/**
 * 30 days, matched to the row's own retention.
 *
 * Long enough that someone who reads the confirmation email a week later still
 * finds their audit waiting, and short enough that a shared or public computer
 * does not keep handing the next person a stranger's lead. The row is pruned on
 * the same clock, so a cookie that outlives its row simply mints a new one
 * rather than erroring.
 */
export const LEAD_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** 32 random bytes, base64url. Not a uuid: this is a secret, not an identifier. */
export function mintLeadToken() {
  return randomBytes(32).toString("base64url");
}

/** The token this request carries, or null. */
export function readLeadToken(request) {
  const value = request?.cookies?.get?.(LEAD_COOKIE)?.value;
  return typeof value === "string" && value.length >= 32 ? value : null;
}

/**
 * Attach the cookie to an outgoing response.
 *
 * `sameSite: "lax"` rather than "strict" on purpose: the visitor leaves for
 * Google's consent screen and comes back by top-level navigation, and "strict"
 * would withhold the cookie on exactly that return — losing the lead at the
 * moment it is about to become an account.
 */
export function setLeadCookie(response, token) {
  response.cookies.set(LEAD_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: LEAD_MAX_AGE_SECONDS,
  });
  return response;
}

export function clearLeadCookie(response) {
  response.cookies.set(LEAD_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}

/**
 * A rate-limiting bucket, not an identity.
 *
 * ⚠️ WE DO NOT STORE IP ADDRESSES. The analysis behind a lead costs real money
 * on an endpoint anyone can reach, so it has to be countable per origin — but
 * counting is all this is for. Salted so the hashes are not a rainbow table of
 * every visitor's address, and truncated because 16 hex characters is far more
 * than enough to keep buckets apart and far less than enough to be interesting
 * on its own.
 *
 * Falls back to a constant when the platform gives us no address, which lumps
 * those requests into one shared bucket. That is the correct failure: a request
 * we cannot attribute should be limited more, not less.
 */
export function hashIp(ip) {
  const salt = process.env.SUPABASE_SECRET_KEY || "blot-lead-salt";
  const value = typeof ip === "string" && ip.trim() ? ip.trim() : "unknown";
  return createHash("sha256").update(`${salt}:${value}`).digest("hex").slice(0, 16);
}

/**
 * The client address behind Vercel's proxy.
 *
 * `x-forwarded-for` is a comma-separated chain and the CLIENT is the first
 * entry — taking the last would bucket every visitor under Vercel's own edge
 * address and turn the per-IP limit into a global one.
 */
export function clientIp(request) {
  const forwarded = request?.headers?.get?.("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request?.headers?.get?.("x-real-ip") || null;
}
