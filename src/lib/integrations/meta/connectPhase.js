"use client";

/**
 * Where a Meta connect is, shared by every surface that shows it: the button
 * that started it and the Integrations card that finishes it.
 *
 *   null        nothing running
 *   "window"    Meta's window is open, waiting on the owner
 *   "exchange"  the window closed with a code, and the server is trading it for
 *               the accounts (the few silent seconds this exists for)
 *   "done"      the connect landed; surfaces wait for their own data to catch up
 *
 * ⚠️ A module value plus an event, not React state, because the two surfaces
 * live in different trees and the card can mount halfway through (opened by the
 * same click). It reads the current phase on mount instead of waiting for the
 * next change.
 */
export const META_CONNECT_EVENT = "blot:meta-connect-phase";

let phase = null;

export function metaConnectPhase() {
  return phase;
}

export function setMetaConnectPhase(next) {
  phase = next;
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(META_CONNECT_EVENT, { detail: next }));
  }
}

export function subscribeMetaConnectPhase(onChange) {
  window.addEventListener(META_CONNECT_EVENT, onChange);
  return () => window.removeEventListener(META_CONNECT_EVENT, onChange);
}
