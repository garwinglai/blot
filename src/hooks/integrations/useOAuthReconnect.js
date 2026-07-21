"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Reconnect an OAuth integration in a popup/tab, then resume the caller's action.
 *
 * The callback tab writes the result to localStorage. Delivering that back to
 * this tab is fragile: providers like Shopify set Cross-Origin-Opener-Policy
 * (severs window.opener → no postMessage), and while this tab sits behind the
 * OAuth tab the browser freezes it (timers/events paused). So the write can land
 * BEFORE or AFTER any single listener is active.
 *
 * The robust answer (mirrors useMetaEmbeddedConnect): keep the listeners
 * PERSISTENT for the hook's lifetime — never gate them on a transient
 * "reconnecting" flag — and re-check localStorage on mount, on `storage`, and on
 * focus/visibility (the events that fire when this tab un-freezes). We only act
 * on a result if THIS hook started a reconnect (`initiatedRef`) and it matches
 * this platform.
 *
 * @param {object} opts
 * @param {string} opts.platform - e.g. "shopify"
 * @param {(result: object) => void} opts.onSuccess
 * @param {(result: object) => void} [opts.onError]
 * @param {object} [opts.params] - query params for the connect URL (e.g. { shop })
 * @returns {{ reconnect: () => void, reconnecting: boolean }}
 */
export default function useOAuthReconnect({ platform, onSuccess, onError, params }) {
  const [reconnecting, setReconnecting] = useState(false);
  const cbRef = useRef({ onSuccess, onError });
  cbRef.current = { onSuccess, onError };
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const popupRef = useRef(null);
  const initiatedRef = useRef(false); // true from reconnect() until resolved

  // Persistent resolution listeners (NOT gated on `reconnecting`).
  useEffect(() => {
    const resolve = (result) => {
      if (!initiatedRef.current) return;
      if (result?.type !== "oauth_callback" || result.integration !== platform) return;
      if (result.timestamp && Date.now() - result.timestamp > 120000) return;
      initiatedRef.current = false;
      setReconnecting(false);
      try { localStorage.removeItem("oauth_callback_result"); } catch { /* ignore */ }
      if (result.error) cbRef.current.onError?.(result);
      else cbRef.current.onSuccess?.(result);
    };
    const drain = () => {
      try {
        const stored = localStorage.getItem("oauth_callback_result");
        if (stored) resolve(JSON.parse(stored));
      } catch { /* ignore */ }
    };

    const onMessage = (e) => {
      if (e.origin === window.location.origin && e.data?.type === "oauth_callback") resolve(e.data);
    };
    const onStorage = (e) => { if (e.key === "oauth_callback_result" && e.newValue) drain(); };
    const onFocus = () => drain();
    const onVisible = () => { if (document.visibilityState === "visible") drain(); };

    window.addEventListener("message", onMessage);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    drain(); // catch-up: result may already be sitting there

    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [platform]);

  // Clear the spinner if the popup is closed for a grace period without resolving
  // (user cancelled). initiatedRef stays set so a late focus-drain can still win.
  useEffect(() => {
    if (!reconnecting) return;
    let closedSince = null;
    const poll = setInterval(() => {
      if (!initiatedRef.current) return;
      if (popupRef.current?.closed) {
        closedSince = closedSince ?? Date.now();
        if (Date.now() - closedSince > 4000) setReconnecting(false);
      } else {
        closedSince = null;
      }
    }, 500);
    return () => clearInterval(poll);
  }, [reconnecting]);

  const reconnect = useCallback(() => {
    const entries = Object.entries(paramsRef.current || {}).filter(([, v]) => v != null);
    const qs = entries.length ? `?${new URLSearchParams(Object.fromEntries(entries))}` : "";
    const url = `/api/integrations/${platform}/connect${qs}`;
    const width = 600, height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const features = `width=${width},height=${height},left=${left},top=${top},popup=yes,scrollbars=yes,resizable=yes`;

    // Clear any stale result so we only react to this flow's completion.
    try { localStorage.removeItem("oauth_callback_result"); } catch { /* ignore */ }
    initiatedRef.current = true;
    setReconnecting(true);
    const popup = window.open(url, `${platform}_oauth`, features);
    popupRef.current = popup;
    if (!popup) window.location.href = url; // popup blocked → full-page fallback
  }, [platform]);

  return { reconnect, reconnecting };
}
