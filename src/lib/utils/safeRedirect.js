/**
 * Validates an untrusted post-auth redirect target to prevent open-redirect attacks.
 *
 * Only same-origin relative paths are allowed. Anything that a browser could
 * interpret as an absolute or external URL (protocol-relative "//", backslash
 * tricks, control characters, or a non-rooted path) falls back to the default.
 *
 * @param {unknown} next - The candidate redirect path (e.g. a "next" query param).
 * @param {string} fallback - Where to send the user if `next` is unsafe or absent.
 * @returns {string} A safe relative path.
 */
export function safeRedirect(next, fallback = "/home") {
  if (typeof next !== "string") return fallback;
  const path = next.trim();
  if (!path.startsWith("/")) return fallback; // must be relative, rooted at "/"
  if (path.startsWith("//")) return fallback; // protocol-relative → external host
  if (path.includes("\\")) return fallback; // backslash tricks browsers normalize
  if (/[\x00-\x1f]/.test(path)) return fallback; // control chars (tab/newline injection)
  return path;
}
