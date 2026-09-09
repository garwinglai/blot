/**
 * Turning a provider's `expires_in` into a column value, and reading it back.
 *
 * ⚠️ `token_expires_at IS NULL` MEANS "NEVER EXPIRES", NOT "UNKNOWN". That is
 * already the read-side convention everywhere: getValidToken's `isExpiring(null)`
 * is false by design, getMetaIntegration skips refresh on a null, and
 * meta/embedded-signup writes null outright for its System User token. These
 * helpers are the write side of that same contract, in one place.
 *
 * ⚠️ META OMITS `expires_in` ENTIRELY FOR NON-EXPIRING TOKEN TYPES, and the
 * obvious arithmetic explodes on it rather than degrading:
 *
 *     const at = new Date();
 *     at.setSeconds(at.getSeconds() + undefined);  // NaN
 *     at.toISOString();                            // RangeError: Invalid time value
 *
 * That RangeError took down the whole Meta OAuth callback, so a successful grant
 * surfaced to the owner as "connection failed". The failure mode is the point:
 * the token was fine, the account was fine, and we threw away a completed
 * connection because of a missing optional field.
 */

/**
 * The `token_expires_at` value for a token that expires in `expiresIn` seconds.
 *
 * @param {number|string|undefined|null} expiresIn Seconds, as the provider sent it.
 * @returns {string|null} ISO timestamp, or null when the token never expires.
 */
export function expiresAtIso(expiresIn) {
  const seconds = Number(expiresIn);
  // Non-finite covers undefined, null, "" and garbage; `<= 0` covers the
  // providers that say "never" with a zero instead of by omission.
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(Date.now() + seconds * 1000).toISOString();
}

/**
 * Whether a stored `token_expires_at` is in the past.
 *
 * ⚠️ NULL IS NOT EXPIRED, AND THE NAIVE CHECK GETS THIS BACKWARDS. `new Date(null)`
 * is the epoch, so `new Date(row.token_expires_at) < new Date()` reports a
 * never-expiring token as expired since 1970 and tells the owner to reconnect an
 * account that was working.
 *
 * @param {string|null|undefined} tokenExpiresAt
 * @returns {boolean}
 */
export function isTokenExpired(tokenExpiresAt) {
  if (!tokenExpiresAt) return false;
  const at = new Date(tokenExpiresAt).getTime();
  // An unparseable timestamp is not evidence of expiry either.
  if (!Number.isFinite(at)) return false;
  return at < Date.now();
}
