/**
 * A signed permission slip for ONE page Blot has already opened, for ONE owner.
 *
 * The landing-page preview route has a standing rule: the client never names a URL, because an
 * endpoint that scrapes whatever an authenticated caller asks for is a scraping proxy. Everywhere
 * else that rule is kept by naming a row the owner owns (a ledger item, a plan) and resolving the
 * URL from it server-side.
 *
 * Chat has no such row in time. The assistant message persists in the BACKGROUND after the stream
 * closes, so at the moment the owner can click the card its id is still `temp-` — looking the URL
 * up by message id would fail exactly when they're fastest. So chat carries proof instead of an
 * address: the tool that opened the page signs {url, userId} on the way out, and the preview route
 * verifies the signature. The owner can open a page Blot opened for them, and nothing else. Same
 * invariant, no round trip, no race.
 *
 * Short-lived on purpose (30 min). A pass is for looking at the page you're being told about right
 * now, not a durable capability — the Report tab and the Review step have their own owned rows for
 * coming back to it later.
 */

import crypto from "crypto";

const PASS_TTL_MS = 30 * 60 * 1000;

// Its own secret, deliberately not the database key. Signing with a credential means every
// routine rotation of that credential silently invalidates outstanding passes — a hidden coupling
// between "rotate a key" and "a button stops working." Server-only, never leaves the server.
function secret() {
  const s = process.env.PAGE_PASS_SECRET;
  if (!s) throw new Error("PAGE_PASS_SECRET must be configured to sign a page pass");
  return s;
}

/**
 * @returns {string|null} an opaque pass, or null when it can't be signed (never throws into a
 *   chat turn — a missing pass costs the owner a button, not their answer).
 */
export function signPagePass(url, userId) {
  if (!url || !userId) return null;
  try {
    const data = JSON.stringify({ u: url, s: userId, t: Date.now() });
    const sig = crypto.createHmac("sha256", secret()).update(data).digest("base64url");
    return `${Buffer.from(data).toString("base64url")}.${sig}`;
  } catch (err) {
    console.warn("[pagePass] could not sign:", err.message);
    return null;
  }
}

/**
 * @returns {string|null} the URL this pass was issued for, or null if it is forged, expired, or
 *   was issued to a different owner.
 */
export function verifyPagePass(pass, userId) {
  try {
    const [dataB64, sig] = String(pass || "").split(".");
    if (!dataB64 || !sig) return null;
    const data = Buffer.from(dataB64, "base64url").toString();
    const expected = crypto.createHmac("sha256", secret()).update(data).digest("base64url");
    // Constant-time compare. Buffers of differing length throw in timingSafeEqual, so length is
    // checked first rather than caught.
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(data);
    if (parsed.s !== userId) return null;
    if (Date.now() - parsed.t > PASS_TTL_MS) return null;
    return parsed.u || null;
  } catch {
    return null;
  }
}
