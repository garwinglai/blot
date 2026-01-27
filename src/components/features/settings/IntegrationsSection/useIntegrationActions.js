"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useIntegrations } from "@/hooks";
import { INTEGRATIONS, groupIntegrations } from "@/data/integrations";

export default function useIntegrationActions() {
  const searchParams = useSearchParams();
  const { integrations, refetch } = useIntegrations();
  const [activeSetup, setActiveSetup] = useState(null);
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

    const { integration, status, error } = event.data;
    if (integration) setConnecting((prev) => ({ ...prev, [integration]: false }));
    if (status === "setup_required" && integration) setActiveSetup(INTEGRATIONS[integration]);
    refetch();
    if (error) console.error("[OAuth] Error:", error, event.data.message);
  }, [refetch]);

  // Listen for popup messages
  useEffect(() => {
    window.addEventListener("message", handleOAuthMessage);
    return () => window.removeEventListener("message", handleOAuthMessage);
  }, [handleOAuthMessage]);

  // Handle URL callback (fallback)
  useEffect(() => {
    const integration = searchParams.get("integration");
    const status = searchParams.get("status");
    if (integration && status === "setup_required") setActiveSetup(INTEGRATIONS[integration]);
    if (integration) refetch();
  }, [searchParams, refetch]);

  // Start OAuth popup flow
  const startOAuth = useCallback((integration) => {
    setConnecting((prev) => ({ ...prev, [integration.id]: true }));
    setPreConnectModal(null); // Close pre-connect modal if open

    const width = 600, height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const popup = window.open(
      integration.connectUrl,
      `${integration.id}_oauth`,
      `width=${width},height=${height},left=${left},top=${top},popup=yes`
    );
    popupRef.current = popup;

    if (!popup) {
      showNotification("Popup blocked. Redirecting...", "warning");
      setTimeout(() => { window.location.href = integration.connectUrl; }, 1500);
      return;
    }

    setTimeout(() => {
      if (popup.closed) {
        showNotification("Popup was blocked. Redirecting...", "warning");
        setTimeout(() => { window.location.href = integration.connectUrl; }, 1500);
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
  const handleConnect = useCallback((integration) => {
    if (integration.preConnectInfo) {
      setPreConnectModal(integration);
    } else {
      startOAuth(integration);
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

  return {
    ...grouped,
    activeSetup,
    setActiveSetup,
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
