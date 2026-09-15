"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startMetaEmbeddedSignup } from "@/lib/integrations/meta/embeddedSignup";

/**
 * Inline Meta embedded-signup connect flow.
 *
 * Used by any gate row that wants to fix its own failure inline — currently
 * meta_account (no token / no ad account) and facebook_page (no page picked
 * during signup). Meta's embedded signup popup re-collects both in a single
 * flow, so the same hook handles both.
 *
 * Robustness mirrors MetaAccountGate's wiring: the embedded-signup SDK
 * callback is the happy path, but if FB.login falls back to a
 * full-page redirect (popup blockers, COAI, mobile WebKit) the user returns
 * via the legacy callback page, which postMessages and writes localStorage.
 * Both signals refresh the gate so it flips without a manual reload.
 *
 * @param {Object} args
 * @param {(result?: Object) => Promise<any>} args.onConnected - called after a
 *   successful connect; typically wired to SWR mutate on the launch-checks key.
 *   Gets the embedded-signup response when the popup path ran, and nothing on a
 *   redirect return.
 * @param {boolean} [args.alreadyOk] - current gate.ok value; used by the
 *   catch-up branch so we don't auto-refresh when the gate already passes.
 */
export function useMetaEmbeddedConnect({ onConnected, alreadyOk = false }) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState(null);
  const expectingCallbackRef = useRef(false);
  // True from the moment the popup is opened until FB.login's callback
  // resolves (success/error/cancel). Suppresses the visibility-triggered
  // refresh so it doesn't fire BEFORE the embedded-signup POST finishes
  // writing the new page_id — otherwise SWR refetches the stale "no page"
  // payload and the row briefly reverts before flipping again.
  const popupInFlightRef = useRef(false);

  const triggerRefresh = useCallback(async (result) => {
    expectingCallbackRef.current = false;
    setError(null);
    // Hold the button's loading state through the SWR refetch so the user
    // doesn't see "Pick a page" reappear for a frame between the popup
    // closing and the gate row flipping green. setConnecting(false) lives in
    // a finally so a thrown refresh still releases the button.
    try {
      await onConnected?.(result);
    } catch (err) {
      setError(err?.message || "Failed to refresh launch checks");
    } finally {
      setConnecting(false);
    }
  }, [onConnected]);

  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.type !== "oauth_callback" || data?.integration !== "meta") return;
      if (data.error) {
        setConnecting(false);
        setError(data.message || data.error);
        return;
      }
      triggerRefresh();
    };

    const handleStorage = (event) => {
      if (event.key !== "oauth_callback_result" || !event.newValue) return;
      try {
        const data = JSON.parse(event.newValue);
        if (data?.type !== "oauth_callback" || data?.integration !== "meta") return;
        if (data.error) {
          setConnecting(false);
          setError(data.message || data.error);
        } else {
          triggerRefresh();
        }
        try { localStorage.removeItem("oauth_callback_result"); } catch { /* ignore */ }
      } catch { /* ignore */ }
    };

    // Catch-up: full-page redirect may have written the callback to
    // localStorage before this component mounted. Only auto-refresh if the
    // gate is currently failing — otherwise we'd refetch unnecessarily.
    try {
      const stored = localStorage.getItem("oauth_callback_result");
      if (stored) {
        const data = JSON.parse(stored);
        if (data?.type === "oauth_callback" && data?.integration === "meta") {
          if (data.error) {
            setError(data.message || data.error);
          } else if (!alreadyOk) {
            triggerRefresh();
          }
          try { localStorage.removeItem("oauth_callback_result"); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }

    window.addEventListener("message", handleMessage);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("storage", handleStorage);
    };
  }, [triggerRefresh, alreadyOk]);

  // Visibility safety net: if FB.login fell back to a full-page redirect
  // and the user returns to the tab, refresh once. Skipped while the popup
  // POST is still in flight — that path fires its own refresh via the
  // FB.login callback, and racing it would fetch stale data.
  useEffect(() => {
    const onVisible = () => {
      if (!expectingCallbackRef.current) return;
      if (popupInFlightRef.current) return;
      if (document.visibilityState === "visible") triggerRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [triggerRefresh]);

  const connect = useCallback(() => {
    setError(null);
    setConnecting(true);
    expectingCallbackRef.current = true;
    popupInFlightRef.current = true;
    startMetaEmbeddedSignup({
      onSuccess: (result) => {
        popupInFlightRef.current = false;
        triggerRefresh(result);
      },
      onError: (message) => {
        popupInFlightRef.current = false;
        setConnecting(false);
        expectingCallbackRef.current = false;
        setError(message || "Connection failed");
      },
      onCancel: () => {
        popupInFlightRef.current = false;
        setConnecting(false);
        expectingCallbackRef.current = false;
      },
    });
  }, [triggerRefresh]);

  return { connecting, error, connect };
}
