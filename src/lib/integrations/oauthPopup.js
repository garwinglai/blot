"use client";

/**
 * The one place an OAuth popup is opened, pointed and closed.
 *
 * ⚠️ A POPUP CAN ONLY BE OPENED WHILE A CLICK IS STILL "ACTIVE". Browsers grant
 * transient activation on a user gesture and take it back about a second later,
 * so `window.open` from a promise callback, a `useEffect`, or anything after an
 * `await` is refused — silently, with a null return and no console error. That
 * is why `reserveOAuthPopup` exists: open a blank window inside the handler while
 * the gesture is live, do the async work, then `sendPopupTo` it once you know the
 * URL. The window survives the wait; the permission to create one does not.
 *
 * ⚠️ SIZING LIVES HERE SO IT CANNOT DRIFT. Two callers open the same popup — the
 * connect button and the Shopify detection flow — and a second copy of the
 * feature string is how one of them quietly ends up a different size.
 */

const WIDTH = 600;
const HEIGHT = 700;

function features() {
  const left = window.screenX + (window.outerWidth - WIDTH) / 2;
  const top = window.screenY + (window.outerHeight - HEIGHT) / 2;
  return [
    `width=${WIDTH}`, `height=${HEIGHT}`, `left=${left}`, `top=${top}`,
    "popup=yes", "menubar=no", "toolbar=no", "location=yes",
    "status=no", "resizable=yes", "scrollbars=yes",
  ].join(",");
}

/**
 * Open the popup. Returns null when the browser refused it, which every caller
 * has to handle — a blocked popup is the normal case, not an exceptional one.
 *
 * `name` matters: reusing it means a second attempt reuses the same window
 * instead of stacking a new one on top of the first.
 */
export function openOAuthPopup(name, url = "about:blank") {
  try {
    return window.open(url, name, features()) || null;
  } catch {
    return null;
  }
}

/** Reserve a blank window now, to be pointed somewhere once the URL is known. */
export function reserveOAuthPopup(name) {
  return openOAuthPopup(name);
}

/**
 * Point a reserved window at the real URL, or null if it is no longer usable.
 *
 * about:blank inherits the opener's origin, so this is a same-origin navigation
 * and setting `location` is allowed. A window the visitor already closed is not
 * an error worth surfacing — the caller opens a fresh one.
 */
export function sendPopupTo(popup, url) {
  if (!popup || popup.closed) return null;
  try {
    popup.location.href = url;
    return popup;
  } catch {
    return null;
  }
}

/** Close a window we opened. Never throws; a closed or severed window is fine. */
export function closeOAuthPopup(popup) {
  if (!popup || popup.closed) return;
  try {
    popup.close();
  } catch {
    /* the opener link was severed by the provider's COOP header — nothing to do */
  }
}
