/**
 * Where a signup actually came from, recorded by us rather than taken on faith.
 *
 * ⚠️ THIS EXISTS BECAUSE WE HAD NO WAY TO CHECK META'S HOMEWORK. A live campaign
 * reported 14 leads while the database held zero new accounts, and working out
 * which number was lying took a full session of digging. With the click id and
 * the campaign tags stored on the user row, that is one query.
 *
 * The pixel is Meta marking its own exam. This is the independent record, and
 * the only reason a disagreement between the two is ever discoverable.
 *
 * FIRST AND LAST TOUCH ARE BOTH KEPT, deliberately. Meta attributes to the LAST
 * click before the conversion, so `last` is what its numbers should agree with;
 * `first` is what actually introduced this person, which is usually the more
 * interesting business answer. Storing one would have made an honest mismatch
 * look like a bug.
 */

/** Params worth keeping. fbclid is the only one Meta can attribute from. */
export const TRACKED_PARAMS = Object.freeze([
  "fbclid", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "gclid", "ttclid", "ref",
]);

/** First-party, readable by our own callback. Short-lived by design. */
export const ATTRIBUTION_COOKIE = "blot_attr";
export const ATTRIBUTION_MAX_AGE_DAYS = 30;

/**
 * The tracked params present on a URL, or null when there are none.
 *
 * Returning null for "nothing to record" is what keeps a plain direct visit from
 * overwriting a real ad click that came before it — see mergeTouch.
 */
export function readTouch(search, now) {
  const params = new URLSearchParams(search || "");
  const out = {};
  for (const key of TRACKED_PARAMS) {
    const value = params.get(key);
    if (value) out[key] = value.slice(0, 512);   // a click id is ~100 chars; cap the pathological case
  }
  if (!Object.keys(out).length) return null;
  return { ...out, at: now };
}

/**
 * Fold a new touch into what we already had.
 *
 * ⚠️ A VISIT WITH NO TRACKING PARAMS MUST NOT ERASE ANYTHING. People click an
 * ad, wander off, and come back by typing the address in — treating that
 * untagged return visit as "last touch" would blank the very attribution we are
 * trying to keep, and the signup would look organic.
 */
export function mergeTouch(existing, touch) {
  if (!touch) return existing || null;
  if (!existing) return { first: touch, last: touch };
  return { first: existing.first || touch, last: touch };
}

/** Parse the cookie payload; a corrupt value is treated as absent, never thrown. */
export function parseAttribution(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function serializeAttribution(value) {
  return encodeURIComponent(JSON.stringify(value));
}

/**
 * Meta's `_fbc` cookie format, rebuilt from a stored click id.
 *
 * Needed if we ever send this conversion through the Conversions API: Meta
 * matches on `fbc`, not on a bare fbclid, and the shape is
 * `fb.1.<creation-ms>.<fbclid>`. Stored rather than derived at send time because
 * the timestamp has to be when the click happened, not when we got around to it.
 */
export function toFbc(touch) {
  if (!touch?.fbclid || !touch?.at) return null;
  const ms = Date.parse(touch.at);
  if (Number.isNaN(ms)) return null;
  return `fb.1.${ms}.${touch.fbclid}`;
}

/** True when this touch came from a Meta ad click. */
export function isMetaTouch(touch) {
  if (!touch) return false;
  if (touch.fbclid) return true;
  return /facebook|instagram|meta|fb/i.test(touch.utm_source || "");
}
