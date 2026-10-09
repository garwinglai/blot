"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { mutate } from "swr";
import { useIntegrations } from "@/hooks";
import { INTEGRATIONS, groupIntegrations } from "@/data/integrations";
import useSettingsShopifyHydration from "@/hooks/settings/useSettingsShopifyHydration";
import useSettingsCanvaSync from "@/hooks/settings/useSettingsCanvaSync";
import { startMetaEmbeddedSignup } from "@/lib/integrations/meta/embeddedSignup";
import { useMetaConnectPhase } from "@/hooks/integrations/useMetaConnectPhase";
import { openOAuthPopup, closeOAuthPopup } from "@/lib/integrations/oauthPopup";

export default function useIntegrationActions() {
  const searchParams = useSearchParams();
  const { integrations, refetch } = useIntegrations();
  const [activeSetup, setActiveSetup] = useState(null);
  // Default ad account, then default pixel. Opens after a Meta connect and from the card.
  // null when closed. Open, it holds the account list a connect saved, if one came back.
  const [metaDefaults, setMetaDefaults] = useState(null);
  const [preConnectModal, setPreConnectModal] = useState(null); // Integration to show pre-connect info for
  const [instagramError, setInstagramError] = useState(null); // Instagram OAuth succeeded but no business account found
  const [instagramConnectedOpen, setInstagramConnectedOpen] = useState(false); // Instagram connected — show success modal
  const [syncing, setSyncing] = useState({});
  const [connecting, setConnecting] = useState({});
  const [disconnecting, setDisconnecting] = useState({});
  const [notification, setNotification] = useState(null);
  const [shopifyHydrationOpen, setShopifyHydrationOpen] = useState(false);
  const [canvaSyncOpen, setCanvaSyncOpen] = useState(false);
  const popupRef = useRef(null);
  const shopifyHydration = useSettingsShopifyHydration();
  const canvaSync = useSettingsCanvaSync();
  // Pull the two callbacks out so effect/callback deps track the functions
  // themselves, not the whole hook object (which is a fresh object each render
  // and would re-fire everything downstream on every stream tick).
  const { startHydration: startShopifyHydration } = shopifyHydration;
  const { setConnected: setCanvaConnected } = canvaSync;

  const grouped = groupIntegrations(integrations);

  const showNotification = useCallback((message, type = "info") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  }, []);

  // Handle OAuth callback from popup
  const handleOAuthMessage = useCallback((event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== "oauth_callback") return;

    /**
     * ⚠️ One result, handled once. The callback page both posts this message and
     * leaves a copy in localStorage for the poll below, so a message that arrived
     * clears the copy. Handled twice, the second pass cleared the Meta cache under
     * the defaults flow's read and it skipped the default-account dialog.
     */
    try { localStorage.removeItem("oauth_callback_result"); } catch { /* storage off */ }

    const { integration, status, error, message, accounts } = event.data;
    if (integration) setConnecting((prev) => ({ ...prev, [integration]: false }));

    /**
     * ⚠️ Close the popup from this side. A provider that sends
     * Cross-Origin-Opener-Policy severs the popup from its opener, and then the
     * callback page's own window.close() is refused.
     */
    closeOAuthPopup(popupRef.current);
    popupRef.current = null;

    // Handle different statuses
    if (status === "setup_required" && integration) {
      setActiveSetup(INTEGRATIONS[integration]);
    }

    // Meta: every granted account is saved (one row per account). The owner then
    // picks a default account and a default pixel, so Blot never has to guess
    // which business a read is about. See MetaDefaultsFlow.
    if (integration === "meta" && status === "connected" && !error) {
      setMetaDefaults({ accounts: accounts || null });
      // Invalidate every Meta-related SWR cache so the Campaigns panel
      // (and any other Meta-data view) shows the newly-connected account
      // immediately on navigation, instead of stale cached data from the
      // prior connection.
      mutate(
        (key) =>
          typeof key === "string" &&
          (key.startsWith("/api/ads/meta") || key.startsWith("/api/integrations/meta")),
        undefined,
        { revalidate: true },
      );
      // Revalidate the welcome tutorial so its Connect Meta step ticks over
      // immediately rather than waiting for its own poll.
      mutate("tutorial");
    }

    refetch();

    // Trigger Shopify hydration after successful connection
    if (integration === "shopify" && !error && status !== "setup_required") {
      startShopifyHydration();
      setShopifyHydrationOpen(true);
      window.dispatchEvent(new CustomEvent("shopify-connected"));
    }

    // Show connected modal — brand kit sync skipped because
    // the Canva Connect API does not expose a /brand-kits endpoint.
    if (integration === "canva" && !error) {
      setCanvaConnected();
      setCanvaSyncOpen(true);
    }

    // Instagram connected — offer a jump to the Research panel's Instagram view.
    if (integration === "instagram" && status === "connected" && !error) {
      setInstagramConnectedOpen(true);
    }

    // Handle errors with user-friendly notifications
    if (error) {
      if (error === "meta_denied" || message === "user_denied") {
        showNotification("Connection cancelled", "info");
      } else if (error === "instagram_no_account") {
        // OAuth succeeded but the account is personal or has no linked Facebook
        // Page — surface an actionable modal with setup steps instead of a toast.
        // `message` carries the precise reason (no Page granted vs no IG linked).
        setInstagramError({ integration: INTEGRATIONS.instagram, message });
      } else {
        console.error("[OAuth] Error:", error, message);
        showNotification(`Connection failed: ${message || error}`, "error");
      }
    }
  }, [refetch, showNotification, startShopifyHydration, setCanvaConnected]);

  // Listen for popup messages
  useEffect(() => {
    window.addEventListener("message", handleOAuthMessage);
    return () => window.removeEventListener("message", handleOAuthMessage);
  }, [handleOAuthMessage]);

  // Poll localStorage for OAuth result (fallback for cross-origin popups where window.opener is null)
  useEffect(() => {
    const interval = setInterval(() => {
      try {
        const stored = localStorage.getItem("oauth_callback_result");
        if (!stored) return;
        localStorage.removeItem("oauth_callback_result");
        const result = JSON.parse(stored);
        if (result?.type === "oauth_callback" && Date.now() - (result.timestamp || 0) < 60000) {
          handleOAuthMessage({ origin: window.location.origin, data: result });
        }
      } catch { /* ignore parse errors */ }
    }, 500);
    return () => clearInterval(interval);
  }, [handleOAuthMessage]);

  // Handle URL callback (fallback for non-popup OAuth flows)
  useEffect(() => {
    const integration = searchParams.get("integration");
    const status = searchParams.get("status");
    if (integration && status === "setup_required") {
      setActiveSetup(INTEGRATIONS[integration]);
    }
    if (integration) refetch();
  }, [searchParams, refetch]);

  // Start OAuth popup flow
  const startOAuth = useCallback(async (integration, options = {}) => {
    setConnecting((prev) => ({ ...prev, [integration.id]: true }));
    setPreConnectModal(null);

    if (integration.id === "meta") {
      startMetaEmbeddedSignup({
        onSuccess: (result) => handleOAuthMessage({
          origin: window.location.origin,
          data: {
            type: "oauth_callback",
            integration: "meta",
            status: "connected",
            accounts: result?.accounts,
          },
        }),
        onError: (message) => handleOAuthMessage({
          origin: window.location.origin,
          data: {
            type: "oauth_callback",
            integration: "meta",
            error: "meta_failed",
            message,
          },
        }),
        onCancel: () => handleOAuthMessage({
          origin: window.location.origin,
          data: {
            type: "oauth_callback",
            integration: "meta",
            error: "meta_denied",
            message: "user_denied",
          },
        }),
      });
      return;
    }

    let connectUrl = integration.connectUrl;
    if (options.shopUrl) {
      const sep = connectUrl.includes("?") ? "&" : "?";
      connectUrl = `${connectUrl}${sep}shop=${encodeURIComponent(options.shopUrl)}`;
    }

    const popupUrl = connectUrl;

    /**
     * ⚠️ Every caller must reach here straight from a click, with no await
     * before this line. Browsers refuse a popup opened after an await.
     */
    const popup = openOAuthPopup(`${integration.id}_oauth`, popupUrl);
    popupRef.current = popup;

    if (!popup) {
      showNotification("Popup blocked. Redirecting...", "warning");
      setTimeout(() => { window.location.href = popupUrl; }, 1500);
      return;
    }

    setTimeout(() => {
      if (popup.closed) {
        showNotification("Popup was blocked. Redirecting...", "warning");
        setTimeout(() => { window.location.href = popupUrl; }, 1500);
      }
    }, 1000);

    const checkClosed = setInterval(() => {
      if (!popup.closed) return;
      clearInterval(checkClosed);
      setConnecting((prev) => ({ ...prev, [integration.id]: false }));
      /**
       * ⚠️ Refetch on close, not only on the message. postMessage needs an opener
       * that COOP may have severed, and the localStorage fallback needs the
       * callback page to have run. A closed popup survives both failures, so the
       * card does not keep showing "Connect" after a saved connection.
       */
      refetch();
    }, 500);
  }, [showNotification, handleOAuthMessage, refetch]);

  // Retry Instagram connect after the user fixes their account setup.
  const handleInstagramRetry = useCallback(() => {
    setInstagramError(null);
    startOAuth(INTEGRATIONS.instagram);
  }, [startOAuth]);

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
      const res = await fetch(integration.disconnectUrl, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      // If Meta-side revoke didn't confirm, the user's previously-shared
      // pages will still appear greyed-out as "Previously shared" on the
      // next reconnect. Tell them how to fully reset.
      if (integration.id === "meta" && data?.success && data?.metaRevoked === false) {
        alert(
          "Removed from Blot, but Meta didn't confirm the revoke.\n\n" +
          "To fully reset (so pages show as fresh on reconnect):\n" +
          "1. Open facebook.com → Settings & Privacy → Settings → Apps and Websites\n" +
          "2. Find Blot AI under Active → Remove\n" +
          "3. Then reconnect inside Blot.",
        );
      }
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

  // From the Meta settings or "Choose default" on the card. `startAt: "pixel"` skips
  // the account dialog, for changing only the pixel.
  const openMetaDefaults = useCallback((startAt = null) => setMetaDefaults({ accounts: null, startAt }), []);

  // The default account and pixel are settled (or skipped). The card, the Campaigns
  // panel and the tutorial all read them.
  const handleMetaDefaultsDone = useCallback(() => {
    setMetaDefaults(null);
    refetch();
    mutate("/api/integrations/meta/accounts");
    mutate("tutorial");
    // The tutorial's Meta summary rereads on this, including when the pixel was skipped.
    window.dispatchEvent(new CustomEvent("meta-pixels-updated"));
  }, [refetch]);

  /**
   * ⚠️ A connect started outside this panel (the chat's Connect Meta) still shows
   * here. Without it the card sat on a plain "Connect" through Meta's window and
   * the seconds the server spends trading the code, which read as frozen.
   */
  const metaPhase = useMetaConnectPhase();
  const metaBusy = metaPhase === "window" || metaPhase === "exchange";

  return {
    ...grouped,
    activeSetup,
    setActiveSetup,
    metaDefaults,
    openMetaDefaults,
    handleMetaDefaultsDone,
    preConnectModal,
    setPreConnectModal,
    instagramError,
    setInstagramError,
    handleInstagramRetry,
    instagramConnectedOpen,
    setInstagramConnectedOpen,
    startOAuth,
    notification,
    syncing,
    connecting: metaBusy ? { ...connecting, meta: true } : connecting,
    disconnecting,
    handleConnect,
    handleDisconnect,
    handleSync,
    shopifyHydration,
    shopifyHydrationOpen,
    setShopifyHydrationOpen,
    canvaSync,
    canvaSyncOpen,
    setCanvaSyncOpen,
  };
}
