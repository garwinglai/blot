/**
 * VAPID configuration for Web Push.
 *
 * VAPID is how a push service (FCM, Mozilla, Apple) knows a message really came
 * from us: we sign every send with the private key, and the browser subscribed
 * using the matching public key. The pair is generated once with
 * `npx web-push generate-vapid-keys` and must NEVER be rotated casually —
 * changing it invalidates every existing subscription silently. Devices keep
 * looking subscribed and simply stop receiving anything.
 *
 * The public key is duplicated as NEXT_PUBLIC_ because the browser needs it at
 * subscribe time. That is safe and by design; the private key is server-only.
 */
import webpush from "web-push";

const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const SUBJECT = process.env.VAPID_SUBJECT || "mailto:team@blot.dev";

/** Whether push can actually be sent. Everything downstream no-ops when false. */
export const isPushConfigured = () => Boolean(PUBLIC_KEY && PRIVATE_KEY);

let configured = false;

/**
 * Apply the keys to the web-push singleton, once per process. Returns false if
 * the env is incomplete so callers can bail without a throw — a missing key must
 * degrade to "no notification", never to a 500 on the route that triggered it.
 */
export function ensureVapid() {
  if (!isPushConfigured()) return false;
  if (!configured) {
    webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
    configured = true;
  }
  return true;
}

export { webpush };
