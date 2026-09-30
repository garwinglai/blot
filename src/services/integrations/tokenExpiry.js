/**
 * Turning a provider's `expires_in` into a column value.
 *
 * ⚠️ `token_expires_at IS NULL` MEANS "NEVER EXPIRES", NOT "UNKNOWN". That is
 * the read-side convention: getValidToken's `isExpiring(null)` is false by design,
 * and meta/embedded-signup writes null outright for its System User token. This
 * helper is the write side of that same contract.
 *
 * ⚠️ META OMITS `expires_in` ENTIRELY FOR NON-EXPIRING TOKEN TYPES, and the
 * obvious arithmetic explodes on it rather than degrading:
 *
 *     const at = new Date();
 *     at.setSeconds(at.getSeconds() + undefined);  // NaN
 *     at.toISOString();                            // RangeError: Invalid time value
 *
 * That RangeError failed a whole OAuth callback, so a successful grant surfaced
 * to the owner as "connection failed" over a missing optional field.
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
