"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useIntegrations } from "@/hooks";
import { INTEGRATIONS, groupIntegrations } from "@/data/integrations";

export default function useIntegrationActions() {
  const searchParams = useSearchParams();
  const { integrations, refetch } = useIntegrations();
  const [activeSetup, setActiveSetup] = useState(null);
  const [accountSelector, setAccountSelector] = useState(null); // Integration needing account selection
  const [preConnectModal, setPreConnectModal] = useState(null); // Integration to show pre-connect info for
  const [syncing, setSyncing] = useState({});
  const [connecting, setConnecting] = useState({});
  const [disconnecting, setDisconnecting] = useState({});
  const [notification, setNotification] = useState(null);
  const popupRef = useRef(null);

  const grouped = groupIntegrations(integrations);

  const showNotification = useCallback((message, type = "info") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  }, []);

  // Handle OAuth callback from popup
  const handleOAuthMessage = useCallback((event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== "oauth_callback") return;

    const { integration, status, error, message } = event.data;
    if (integration) setConnecting((prev) => ({ ...prev, [integration]: false }));
    
    // Handle different statuses
    if (status === "setup_required" && integration) {
      setActiveSetup(INTEGRATIONS[integration]);
    } else if (status === "select_account" && integration) {
      // Need to select an ad account - show selector after refetch
      refetch().then(() => {
        setAccountSelector(INTEGRATIONS[integration]);
      });
      return; // Early return to avoid double refetch
    }
    
    refetch();

    // Handle errors with user-friendly notifications
    if (error) {
      // User denied the OAuth request - this is expected, not a real error
      if (error === "meta_denied" || message === "user_denied") {
        showNotification("Connection cancelled", "info");
      } else {
        // Actual errors
        console.error("[OAuth] Error:", error, message);
        showNotification(`Connection failed: ${message || error}`, "error");
      }
    }
  }, [refetch, showNotification]);

  // Listen for popup messages
  useEffect(() => {
    window.addEventListener("message", handleOAuthMessage);
    return () => window.removeEventListener("message", handleOAuthMessage);
  }, [handleOAuthMessage]);

  // Handle URL callback (fallback)
  useEffect(() => {
    const integration = searchParams.get("integration");
    const status = searchParams.get("status");
    if (integration && status === "setup_required") {
      setActiveSetup(INTEGRATIONS[integration]);
    } else if (integration && status === "select_account") {
      setAccountSelector(INTEGRATIONS[integration]);
    }
    if (integration) refetch();
  }, [searchParams, refetch]);

  // Start OAuth popup flow
  const startOAuth = useCallback((integration, options = {}) => {
    setConnecting((prev) => ({ ...prev, [integration.id]: true }));
    setPreConnectModal(null); // Close pre-connect modal if open

    // Build connect URL with optional shop param (for Shopify)
    let connectUrl = integration.connectUrl;
    if (options.shopUrl) {
      const sep = connectUrl.includes("?") ? "&" : "?";
      connectUrl = `${connectUrl}${sep}shop=${encodeURIComponent(options.shopUrl)}`;
    }

    const width = 600, height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    // Explicit popup features to ensure it opens as a popup, not a tab
    const features = [
      `width=${width}`,
      `height=${height}`,
      `left=${left}`,
      `top=${top}`,
      "menubar=no",
      "toolbar=no",
      "location=yes",
      "status=no",
      "resizable=yes",
      "scrollbars=yes",
    ].join(",");

    const popup = window.open(
      connectUrl,
      `${integration.id}_oauth`,
      features
    );
    popupRef.current = popup;

    if (!popup) {
      showNotification("Popup blocked. Redirecting...", "warning");
      setTimeout(() => { window.location.href = connectUrl; }, 1500);
      return;
    }

    setTimeout(() => {
      if (popup.closed) {
        showNotification("Popup was blocked. Redirecting...", "warning");
        setTimeout(() => { window.location.href = connectUrl; }, 1500);
      }
    }, 1000);

    const checkClosed = setInterval(() => {
      if (popup.closed) {
        clearInterval(checkClosed);
        setConnecting((prev) => ({ ...prev, [integration.id]: false }));
      }
    }, 500);
  }, [showNotification]);

  // Handle connect button click - show pre-connect modal if needed, otherwise start OAuth
  const handleConnect = useCallback((integration, options = {}) => {
    if (integration.preConnectInfo && !options.fromModal) {
      setPreConnectModal(integration);
    } else {
      startOAuth(integration, options);
    }
  }, [startOAuth]);

  const handleDisconnect = useCallback(async (integration) => {
    setDisconnecting((prev) => ({ ...prev, [integration.id]: true }));
    try {
      await fetch(integration.disconnectUrl, { method: "POST" });
      refetch();
    } finally {
      setDisconnecting((prev) => ({ ...prev, [integration.id]: false }));
    }
  }, [refetch]);

  const handleSync = useCallback(async (integration) => {
    setSyncing((prev) => ({ ...prev, [integration.id]: true }));
    try {
      const res = await fetch(integration.refreshUrl, { method: "POST" });
      const data = await res.json();
      if (data.setup_required) setActiveSetup(integration);
      refetch();
    } finally {
      setSyncing((prev) => ({ ...prev, [integration.id]: false }));
    }
  }, [refetch]);

  // Handle account selection complete
  const handleAccountSelected = useCallback(() => {
    setAccountSelector(null);
    refetch();
    showNotification("Ad account connected successfully", "info");
  }, [refetch, showNotification]);

  return {
    ...grouped,
    activeSetup,
    setActiveSetup,
    accountSelector,
    setAccountSelector,
    handleAccountSelected,
    preConnectModal,
    setPreConnectModal,
    startOAuth,
    notification,
    syncing,
    connecting,
    disconnecting,
    handleConnect,
    handleDisconnect,
    handleSync,
  };
}
