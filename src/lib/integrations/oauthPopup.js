"use client";

/**
 * The one place an OAuth popup is opened, pointed and closed.
 *
 * ⚠️ A POPUP CAN ONLY BE OPENED WHILE A CLICK IS STILL "ACTIVE". Browsers grant
 * transient activation on a user gesture and take it back about a second later,
 * so `window.open` from a promise callback, a `useEffect`, or anything after an
 * `await` is refused — silently, with a null return and no console error. So a
 * flow with async work to do first has to show its result and take a second
 * click, rather than opening a window on the visitor's behalf when they are no
 * longer clicking. ShopifyConnectFlow learned this one the hard way.
 *
 * ⚠️ SIZING LIVES HERE SO IT CANNOT DRIFT. A second copy of the feature string
 * elsewhere is how one caller quietly ends up with a differently sized window.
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

/** Close a window we opened. Never throws; a closed or severed window is fine. */
export function closeOAuthPopup(popup) {
  if (!popup || popup.closed) return;
  try {
    popup.close();
  } catch {
    /* the opener link was severed by the provider's COOP header — nothing to do */
  }
}
