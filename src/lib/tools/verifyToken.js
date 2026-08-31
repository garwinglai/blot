/**
 * The one credential in the free-tool flow.
 *
 * A visitor at /tools has no account and no session. What they get instead is a
 * random token mailed to the address they claim to own, and clicking the link is
 * simultaneously the proof the address is real and the instruction to spend money
 * reading their page. Those two things being the same event is the whole design:
 * nothing expensive runs until a real inbox has been demonstrated.
 *
 * ⚠️ THE HASH IS STORED, THE TOKEN IS NOT. This is a bearer credential that
 * unlocks a paid analysis, so it gets password-reset treatment. A read of
 * free_tool_runs must not be enough to run somebody else's analysis, and it must
 * not be enough to open a report that was written for somebody else's inbox.
 *
 * ⚠️ THIS TOKEN LIVES IN A URL, WHICH IS THE OPPOSITE OF THE LEAD COOKIE'S RULE
 * (see lib/onboarding/leadToken.js, "NEVER IN A URL") — and the difference is not
 * an inconsistency. The lead token is a long-lived session credential that must
 * survive an OAuth round trip, so a cookie is the only safe home for it. This one
 * has to arrive by email, so a URL is the only delivery there is. The exposure
 * that buys is bounded deliberately: it expires in 24 hours if unused, it stops
 * being able to spend anything the first time it is used, and it grants read on
 * exactly one report.
 */

import { createHash, randomBytes, timingSafeEqual } from "crypto";

/**
 * 24 hours.
 *
 * Long enough for somebody who checks email in the evening, short enough that a
 * link sitting in a forwarded thread is not a standing invitation to spend our
 * money. Matches the table's `expires_at` default, and the two must move together.
 */
export const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * ⚠️ THERE IS NO RESEND ENDPOINT, AND THAT IS THE SAFER DESIGN RATHER THAN A
 * MISSING FEATURE. A resend button can only identify the run by email address,
 * which would mean adding the one lookup freeToolStore exists to forbid — and a
 * public endpoint that takes an email and sends mail about it is a way to
 * repeatedly mail a stranger whose address someone typed in.
 *
 * "Didn't get it? Fill the form in again" does the same job with none of that: a
 * pending run has not spent anything so it does not count against the cap, and
 * submitting again simply mints a fresh token. The old row expires on its own.
 */

/**
 * 32 random bytes, base64url.
 *
 * Not a uuid. A uuid is an identifier that happens to be hard to guess; this is a
 * secret, and the distinction matters the day somebody decides a uuid is fine to
 * log. 256 bits is not guessable at any rate an attacker can send requests.
 */
export function mintVerifyToken() {
  return randomBytes(32).toString("base64url");
}

/**
 * What goes in the database.
 *
 * Unsalted sha256 rather than a KDF, and that is correct here rather than lazy:
 * a KDF exists to make LOW-ENTROPY secrets expensive to brute force, and this
 * input is 256 bits of CSPRNG output. There is no dictionary to run against it.
 * A per-row salt would also break the only lookup this table does — find the row
 * FOR this token — by making it un-indexable.
 */
export function hashVerifyToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

/**
 * Is this a token-shaped string at all.
 *
 * Cheap rejection before touching the database, so a crawler walking /tools/r/
 * with junk paths costs a regex rather than a query. Deliberately loose about
 * length: it checks the alphabet and a floor, not an exact size, so the token
 * length can change without stranding links already in people's inboxes.
 */
export function looksLikeVerifyToken(value) {
  return typeof value === "string" && value.length >= 32 && /^[A-Za-z0-9_-]+$/.test(value);
}

/**
 * Constant-time comparison of two hex digests.
 *
 * The database lookup is by hash and is already an equality test in Postgres, so
 * this is belt and braces for any caller that ends up comparing in JS. `!==` on
 * strings returns as soon as it finds a differing byte, which leaks how much of a
 * guess was right; over enough requests that is a token recovered one character
 * at a time.
 */
export function verifyTokenMatches(rawToken, storedHash) {
  if (!looksLikeVerifyToken(rawToken) || typeof storedHash !== "string") return false;
  const a = Buffer.from(hashVerifyToken(rawToken), "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Has an unused link run out of time. */
export function isExpired(expiresAt, now = Date.now()) {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) && t < now;
}
