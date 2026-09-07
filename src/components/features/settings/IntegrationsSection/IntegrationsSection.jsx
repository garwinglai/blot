"use client";

import { useEffect } from "react";
import { mutate } from "swr";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useBrandKit } from "@/hooks";
import { INTEGRATIONS } from "@/data/integrations";
import useIntegrationActions from "./useIntegrationActions";
import IntegrationGroup from "./IntegrationGroup";
import IntegrationSetupModal from "./IntegrationSetupModal";
import PreConnectModal from "./PreConnectModal";
import NotificationBanner from "./NotificationBanner";
import AdAccountSelectorModal from "./AdAccountSelectorModal";
import PixelSelectorModal from "./PixelSelectorModal";
import { ShopifyHydrationModal } from "./ShopifyHydrationModal";
import { CanvaSyncModal } from "./CanvaSyncModal";
import { MetaConnectedModal } from "./MetaConnectedModal";
import InstagramAccountErrorModal from "./InstagramAccountErrorModal";
import InstagramConnectedModal from "./InstagramConnectedModal";

export default function IntegrationsSection() {
  const router = useRouter();
  // A needs_reconnection flag set elsewhere (e.g. the import modal on /home)
  // won't show on the card until the integrations list revalidates. The SWR
  // hook is configured revalidateOnFocus:false + 60s dedup, so force a refresh
  // when this panel mounts so an expired/revoked connection surfaces here.
  useEffect(() => { mutate("user-integrations"); }, []);
  const { openPanel } = useWorkspace();
  // Navigate with the panel param in the URL directly. openPanel() only mutates
  // the CURRENT URL via replaceState, so calling it before router.push leaves
  // you on /home?panel=campaigns with this panel's params still attached if
  // the push race-loses. WorkspaceContext reads `panel` from searchParams on
  // mount, so a clean push to /home?panel=<x> just works.
  const goToAssets = () => { router.push("/home?panel=assets"); };
  const goToCampaigns = () => { router.push("/home?panel=campaigns"); };
  const goToResearchInstagram = () => { router.push("/home?panel=research&tab=instagram"); };
  const { brandKit } = useBrandKit();
  const {
    connected,
    available,
    comingSoon,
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
  } = useIntegrationActions();

  const handlers = {
    onConnect: handleConnect,
    onDisconnect: handleDisconnect,
    onSetup: setActiveSetup,
    onSelectAccount: setAccountSelector,
    onSelectPixel: handleSelectPixel,
  };
  const states = { syncing, connecting, disconnecting };

  // Get ad accounts for the account selector modal. The callback writes them
  // as `ad_accounts`; `/select-accounts` writes them as `all_available_accounts`.
  // Accept either so reconnected users don't see an empty list.
  const getAdAccountsForSelector = () => {
    if (!accountSelector) return [];
    const allIntegrations = [...connected, ...available];
    const integration = allIntegrations.find((i) => i.id === accountSelector.id);
    const md = integration?.userIntegration?.metadata;
    return md?.ad_accounts || md?.all_available_accounts || [];
  };

  return (
    <div>
      {/* ⚠️ NO HEADING HERE. This is the body of the Integrations PANEL now, and
          that panel already prints the name and the line under it — see
          IntegrationsPanel. It used to open with its own "Blot's friends."
          title, which under a panel header is two titles stacked. */}
      <NotificationBanner notification={notification} />

      <IntegrationGroup title="Connected" items={connected} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Available" items={available} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Coming Soon" items={comingSoon} handlers={handlers} states={states} cols={3} />

      <PreConnectModal
        integration={preConnectModal}
        onContinue={(options) => startOAuth(preConnectModal, options)}
        /**
         * ⚠️ IT POSTS THE MESSAGE THE OAUTH POPUP WOULD HAVE POSTED, ON PURPOSE.
         * Everything that has to happen after a Shopify connection — refetch the
         * integrations, start the product hydration, open its modal, fire the
         * `shopify-connected` event the intake step listens for — already hangs
         * off `handleOAuthMessage`. Re-implementing that chain for the keys path
         * would give us two versions of it to keep in step, and the second one
         * would be the one that quietly missed a step.
         */
        onConnected={() => {
          setPreConnectModal(null);
          window.postMessage(
            { type: "oauth_callback", integration: "shopify", status: "connected" },
            window.location.origin,
          );
        }}
        onClose={() => setPreConnectModal(null)}
        defaultShopUrl={brandKit?.business?.source_url || ""}
      />

      <IntegrationSetupModal
        integration={activeSetup}
        onClose={() => setActiveSetup(null)}
        onRefresh={() => handleSync(activeSetup)}
        syncing={syncing[activeSetup?.id]}
      />

      <AdAccountSelectorModal
        integration={accountSelector}
        adAccounts={getAdAccountsForSelector()}
        onSelect={handleAccountSelected}
        onConnectPixel={() => handleSelectPixel(INTEGRATIONS.meta)}
        onClose={() => setAccountSelector(null)}
      />

      <PixelSelectorModal
        integration={pixelSelector}
        onSelect={handlePixelSelected}
        onGoToCampaigns={() => { handlePixelSelected(); goToCampaigns(); }}
        onClose={() => setPixelSelector(null)}
      />

      <ShopifyHydrationModal
        isOpen={shopifyHydrationOpen}
        onClose={() => setShopifyHydrationOpen(false)}
        hydration={shopifyHydration}
        onGoToProducts={() => { setShopifyHydrationOpen(false); router.push("/home?panel=products"); }}
      />

      <CanvaSyncModal
        isOpen={canvaSyncOpen}
        onClose={() => setCanvaSyncOpen(false)}
        canvaSync={canvaSync}
        onGoToAssets={() => { setCanvaSyncOpen(false); goToAssets(); }}
        onReconnect={() => handleConnect(INTEGRATIONS.canva)}
      />

      <MetaConnectedModal
        isOpen={metaConnectedOpen}
        onClose={() => setMetaConnectedOpen(false)}
        onGoToCampaigns={() => { setMetaConnectedOpen(false); goToCampaigns(); }}
        account={metaConnectedAccount}
      />

      <InstagramAccountErrorModal
        integration={instagramError?.integration}
        message={instagramError?.message}
        onRetry={handleInstagramRetry}
        onClose={() => setInstagramError(null)}
      />

      <InstagramConnectedModal
        isOpen={instagramConnectedOpen}
        onClose={() => setInstagramConnectedOpen(false)}
        onGoToResearch={() => { setInstagramConnectedOpen(false); goToResearchInstagram(); }}
      />
    </div>
  );
}
