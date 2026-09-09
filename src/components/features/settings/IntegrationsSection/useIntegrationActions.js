"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { mutate } from "swr";
import { useIntegrations } from "@/hooks";
import { INTEGRATIONS, groupIntegrations } from "@/data/integrations";
import useSettingsShopifyHydration from "@/hooks/settings/useSettingsShopifyHydration";
import useSettingsCanvaSync from "@/hooks/settings/useSettingsCanvaSync";
import { startMetaEmbeddedSignup } from "@/lib/integrations/meta/embeddedSignup";
import { openOAuthPopup, closeOAuthPopup } from "@/lib/integrations/oauthPopup";

export default function useIntegrationActions() {
  const searchParams = useSearchParams();
  const { integrations, refetch } = useIntegrations();
  const [activeSetup, setActiveSetup] = useState(null);
  const [accountSelector, setAccountSelector] = useState(null); // Integration needing account selection
  const [pixelSelector, setPixelSelector] = useState(null); // Integration needing pixel selection
  const [preConnectModal, setPreConnectModal] = useState(null); // Integration to show pre-connect info for
  const [instagramError, setInstagramError] = useState(null); // Instagram OAuth succeeded but no business account found
  const [instagramConnectedOpen, setInstagramConnectedOpen] = useState(false); // Instagram connected — show success modal
  const [syncing, setSyncing] = useState({});
  const [connecting, setConnecting] = useState({});
  const [disconnecting, setDisconnecting] = useState({});
  const [notification, setNotification] = useState(null);
  const [shopifyHydrationOpen, setShopifyHydrationOpen] = useState(false);
  const [canvaSyncOpen, setCanvaSyncOpen] = useState(false);
  const [metaConnectedOpen, setMetaConnectedOpen] = useState(false);
  const [metaConnectedAccount, setMetaConnectedAccount] = useState(null);
  const popupRef = useRef(null);
  const pendingPixelCheck = useRef(false); // Flag: check for pixel selection after next refetch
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

  // After refetch, check if we need to show pixel selector (triggered by pendingPixelCheck)
  useEffect(() => {
    if (!pendingPixelCheck.current || !integrations?.length) return;
    pendingPixelCheck.current = false;
    const metaInt = integrations.find((i) => i.platform === "meta" && i.ad_account_id);
    if (!metaInt) return;
    const meta = metaInt.metadata;
    // Embedded Signup picks the pixel inside Meta's popup, so the in-Blot
    // selector should never auto-fire for those connections. Surface a
    // confirmation modal that points the user at the Campaigns panel.
    if (meta?.connection_method === "embedded_signup") {
      // ⚠️ THE MODAL SHOWS DURING THE TUTORIAL TOO, and it used to be suppressed
      // here. Confirming the connection worked is the reason it exists, and
      // hiding it left the owner staring at a closed popup wondering whether it
      // took. What must not appear mid-tutorial is its shortcut to Campaigns —
      // that skips the step the walkthrough is about to teach — so the modal
      // itself hides that button instead. See MetaConnectedModal.
      setMetaConnectedAccount({
        businessName: meta.business_name || null,
        adAccountName: meta.ad_account_name || null,
      });
      setMetaConnectedOpen(true);
      window.dispatchEvent(new CustomEvent("meta-pixels-updated"));
      return;
    }
    if (!meta?.pixel_id) {
      setPixelSelector({ ...INTEGRATIONS.meta, userIntegration: metaInt });
    } else {
      showNotification("Meta Ads connected successfully", "info");
      window.dispatchEvent(new CustomEvent("meta-pixels-updated"));
    }
  }, [integrations, showNotification]);

  // Handle OAuth callback from popup
  const handleOAuthMessage = useCallback((event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== "oauth_callback") return;

    const { integration, status, error, message } = event.data;
    if (integration) setConnecting((prev) => ({ ...prev, [integration]: false }));

    /**
     * ⚠️ WE CLOSE IT, BECAUSE IT OFTEN CANNOT CLOSE ITSELF. The callback page
     * calls window.close(), but a provider that sends Cross-Origin-Opener-Policy
     * on its consent screen severs the popup from its opener for good, and a
     * severed window is refused when it tries. That is why the page has a "you
     * can close this window" fallback, and why people were closing it by hand.
     * The handle we kept still works from this side more often than not.
     */
    closeOAuthPopup(popupRef.current);
    popupRef.current = null;

    // Handle different statuses
    if (status === "setup_required" && integration) {
      setActiveSetup(INTEGRATIONS[integration]);
    }

    // Meta: granted accounts are auto-connected by the callback (one row per
    // granted account) — no in-Blot selector. Chain straight to pixel selection.
    if (integration === "meta" && status === "connected" && !error) {
      pendingPixelCheck.current = true;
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
      // Revalidate the welcome tutorial so its last step ("Connect Meta")
      // ticks over immediately rather than waiting for its own poll. The
      // floating checklist this used to refresh is gone; same idea, one reader.
      mutate("tutorial");
    }

    refetch();

    // Trigger Shopify hydration after successful connection
    if (integration === "shopify" && !error && status !== "setup_required") {
      startShopifyHydration();
      setShopifyHydrationOpen(true);
      // Notify in-app listeners (intake brand-economics step) so they can
      // refetch brand kit and surface the freshly-synced AOV without the
      // user having to navigate away from intake.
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
        onSuccess: () => handleOAuthMessage({
          origin: window.location.origin,
          data: {
            type: "oauth_callback",
            integration: "meta",
            status: "connected",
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
     * ⚠️ EVERY CALLER REACHES HERE FROM A CLICK, AND THAT IS LOAD-BEARING. A
     * browser refuses a popup opened after an await, so a flow with async work to
     * do (Shopify has to look the store up) shows its result and takes a second
     * click rather than opening a window nobody is asking for any more.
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
       * ⚠️ REFETCH ON CLOSE, NOT ONLY ON THE MESSAGE. postMessage needs an opener
       * the provider's COOP header may have severed, and the localStorage fallback
       * needs the callback page to have run at all. Both can miss, and when they
       * did the connection was already saved server-side while the page went on
       * showing "Connect" until somebody reloaded it. A closed popup is the one
       * signal that survives either failure, so it is the one we refresh on.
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

  // Handle account selection complete — user chooses next step from success screen
  const handleAccountSelected = useCallback(() => {
    setAccountSelector(null);
    refetch();
    // Picking the ad account is the moment Meta becomes SPENDABLE, which is the
    // only thing the tutorial's last step counts. See /api/tutorial.
    mutate("tutorial");
  }, [refetch]);

  // Handle pixel selection complete
  const handlePixelSelected = useCallback(() => {
    setPixelSelector(null);
    refetch();
    showNotification("Pixel connected successfully", "info");
  }, [refetch, showNotification]);

  // Open pixel selector for an integration (attaches fresh userIntegration data)
  const handleSelectPixel = useCallback((integration) => {
    const metaInt = integrations?.find((i) => i.platform === "meta" && i.ad_account_id);
    setPixelSelector({ ...integration, userIntegration: metaInt || integration.userIntegration });
  }, [integrations]);

  return {
    ...grouped,
    activeSetup,
    setActiveSetup,
    accountSelector,
    setAccountSelector,
    handleAccountSelected,
    pixelSelector,
    setPixelSelector,
    handlePixelSelected,
    handleSelectPixel,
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
    connecting,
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
    metaConnectedOpen,
    setMetaConnectedOpen,
    metaConnectedAccount,
  };
}
