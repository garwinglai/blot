"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useIntegrations } from "@/hooks";
import { startMetaEmbeddedSignup } from "@/lib/integrations/meta/embeddedSignup";

/**
 * Lightweight OAuth popup hook for onboarding.
 * Extracts the core popup + postMessage pattern from useIntegrationActions
 * without modal state coupling.
 */
export default function useOnboardingOAuth() {
  const [connecting, setConnecting] = useState(null); // integration id
  const [lastResult, setLastResult] = useState(null);
  const [error, setError] = useState(null);
  const popupRef = useRef(null);
  const { refetch: refetchIntegrations } = useIntegrations();

  // Process an OAuth callback result (shared by postMessage and localStorage)
  const handleOAuthResult = useCallback((result) => {
    setConnecting(null);
    setLastResult(result);

    if (result.error) {
      if (result.error === "meta_denied" || result.message === "user_denied") {
        setError("Connection cancelled");
      } else {
        setError(result.message || result.error);
      }
    } else {
      setError(null);
    }

    refetchIntegrations();
  }, [refetchIntegrations]);

  // Listen for OAuth callback via postMessage
  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== "oauth_callback") return;
      handleOAuthResult(event.data);
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [handleOAuthResult]);

  // Fallback: listen for OAuth callback via localStorage (cross-origin popups)
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== "oauth_callback_result" || !event.newValue) return;
      try {
        const result = JSON.parse(event.newValue);
        if (result?.type === "oauth_callback") {
          handleOAuthResult(result);
          localStorage.removeItem("oauth_callback_result");
        }
      } catch { /* ignore parse errors */ }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [handleOAuthResult]);

  const startOAuth = useCallback(async (integration, options = {}) => {
    setConnecting(integration.id);
    setError(null);
    setLastResult(null);

    if (integration.id === "meta") {
      startMetaEmbeddedSignup({
        onSuccess: () => handleOAuthResult({
          type: "oauth_callback",
          integration: "meta",
          status: "connected",
        }),
        onError: (message) => handleOAuthResult({
          type: "oauth_callback",
          integration: "meta",
          error: "meta_failed",
          message,
        }),
        onCancel: () => handleOAuthResult({
          type: "oauth_callback",
          integration: "meta",
          error: "meta_denied",
          message: "user_denied",
        }),
      });
      return;
    }

    let connectUrl = integration.connectUrl;
    if (options.shopUrl) {
      const sep = connectUrl.includes("?") ? "&" : "?";
      connectUrl = `${connectUrl}${sep}shop=${encodeURIComponent(options.shopUrl)}`;
    }

    let popupUrl = connectUrl;

    const width = 600, height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const features = [
      `width=${width}`, `height=${height}`, `left=${left}`, `top=${top}`,
      "popup=yes", "menubar=no", "toolbar=no", "location=yes",
      "status=no", "resizable=yes", "scrollbars=yes",
    ].join(",");

    const popup = window.open(popupUrl, `${integration.id}_oauth`, features);
    popupRef.current = popup;

    if (!popup) {
      setError("Popup blocked. Please allow popups and try again.");
      setConnecting(null);
      return;
    }

    // Detect popup closed — also check localStorage for result
    const checkClosed = setInterval(() => {
      if (popup.closed) {
        clearInterval(checkClosed);
        try {
          const stored = localStorage.getItem("oauth_callback_result");
          if (stored) {
            const result = JSON.parse(stored);
            if (result?.type === "oauth_callback") {
              handleOAuthResult(result);
              localStorage.removeItem("oauth_callback_result");
              return;
            }
          }
        } catch { /* ignore */ }
        setConnecting(null);
      }
    }, 500);
  }, [handleOAuthResult]);

  const clearError = useCallback(() => setError(null), []);

  return { connecting, lastResult, error, startOAuth, clearError };
}
