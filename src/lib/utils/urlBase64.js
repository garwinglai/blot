/**
 * Convert a URL-safe base64 VAPID public key into the Uint8Array that
 * PushManager.subscribe demands.
 *
 * The key is published as URL-safe base64 (`-` and `_` instead of `+` and `/`,
 * padding stripped) because it travels in env vars and JSON. The Push API takes
 * raw bytes and rejects the string form with a confusing InvalidCharacterError,
 * so this conversion is not optional plumbing — it is the only reason
 * subscribing works.
 */
export function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}
