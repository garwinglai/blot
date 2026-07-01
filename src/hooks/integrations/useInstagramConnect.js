"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Drive the Instagram OAuth popup from anywhere (e.g. the Research panel's
 * connect CTA). Mirrors the popup + postMessage/localStorage handshake the
 * settings IntegrationsSection uses, scoped to the instagram integration.
 *
 *   onConnected() — fired when OAuth lands a connected account
 *   onError(msg)  — fired on denial or "no business account" cases
 */
export function useInstagramConnect({ onConnected, onError } = {}) {
  const popupRef = useRef(null);

  const handleMessage = useCallback((event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== "oauth_callback") return;
    if (event.data.integration !== "instagram") return;
    if (event.data.error) {
      onError?.(event.data.message || event.data.error);
      return;
    }
    onConnected?.();
  }, [onConnected, onError]);

  useEffect(() => {
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [handleMessage]);

  // Fallback for cross-origin popups where window.opener is null.
  useEffect(() => {
    const interval = setInterval(() => {
      try {
        const stored = localStorage.getItem("oauth_callback_result");
        if (!stored) return;
        const result = JSON.parse(stored);
        if (
          result?.type === "oauth_callback" &&
          result.integration === "instagram" &&
          Date.now() - (result.timestamp || 0) < 60000
        ) {
          localStorage.removeItem("oauth_callback_result");
          handleMessage({ origin: window.location.origin, data: result });
        }
      } catch {
        /* ignore parse errors */
      }
    }, 500);
    return () => clearInterval(interval);
  }, [handleMessage]);

  const connect = useCallback(() => {
    const width = 600, height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const features = [
      `width=${width}`, `height=${height}`, `left=${left}`, `top=${top}`,
      "popup=yes", "menubar=no", "toolbar=no", "location=yes", "status=no", "resizable=yes", "scrollbars=yes",
    ].join(",");

    const popup = window.open("/api/integrations/instagram/connect", "instagram_oauth", features);
    popupRef.current = popup;
    if (!popup) {
      window.location.href = "/api/integrations/instagram/connect";
    }
  }, []);

  return { connect };
}
