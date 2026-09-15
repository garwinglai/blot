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
import MetaDefaultsFlow from "./MetaDefaultsFlow";
import { ShopifyHydrationModal } from "./ShopifyHydrationModal";
import { CanvaSyncModal } from "./CanvaSyncModal";
import InstagramAccountErrorModal from "./InstagramAccountErrorModal";
import InstagramConnectedModal from "./InstagramConnectedModal";

export default function IntegrationsSection() {
  const router = useRouter();
  // A needs_reconnection flag set elsewhere (e.g. the import modal on /home)
  // won't show on the card until the integrations list revalidates. The SWR
  // hook is configured revalidateOnFocus:false + 60s dedup, so force a refresh
  // when this tab mounts so an expired/revoked connection surfaces here.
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
  } = useIntegrationActions();

  const handlers = {
    onConnect: handleConnect,
    onDisconnect: handleDisconnect,
    onSetup: setActiveSetup,
    // Wrapped, because a card calls every handler with the integration as its argument.
    onSelectAccount: () => openMetaDefaults(),
    onSelectPixel: () => openMetaDefaults("pixel"),
  };
  const states = { syncing, connecting, disconnecting };

  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Integrations</h2>
      <p className="text-sm text-slate mb-4">
        The accounts Blot works through. Meta is what campaigns launch to, and the rest are where your products, customers, and creative come from.
      </p>
      <NotificationBanner notification={notification} />

      <IntegrationGroup title="Connected" items={connected} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Available" items={available} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Coming Soon" items={comingSoon} handlers={handlers} states={states} cols={3} />

      <PreConnectModal
        integration={preConnectModal}
        onContinue={(options) => startOAuth(preConnectModal, options)}
        /**
         * ⚠️ Posts the same message the OAuth popup would, on purpose. Everything
         * after a Shopify connection (refetch, product hydration, its modal, the
         * `shopify-connected` event) hangs off `handleOAuthMessage`, so the keys
         * path reuses that chain instead of keeping a second copy in step.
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

      <MetaDefaultsFlow
        open={Boolean(metaDefaults)}
        accountsFromConnect={metaDefaults?.accounts}
        startAt={metaDefaults?.startAt}
        onDone={handleMetaDefaultsDone}
        onGoToCampaigns={goToCampaigns}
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
