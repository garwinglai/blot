"use client";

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

export default function IntegrationsSection() {
  const router = useRouter();
  const { openPanel } = useWorkspace();
  const goToAssets = () => { openPanel("assets"); router.push("/home"); };
  const goToCampaigns = () => { openPanel("campaigns"); router.push("/home"); };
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
    onSelectAccount: setAccountSelector,
    onSelectPixel: handleSelectPixel,
  };
  const states = { syncing, connecting, disconnecting };

  // Get ad accounts for the account selector modal
  const getAdAccountsForSelector = () => {
    if (!accountSelector) return [];
    // Find the user integration for this platform
    const allIntegrations = [...connected, ...available];
    const integration = allIntegrations.find((i) => i.id === accountSelector.id);
    return integration?.userIntegration?.metadata?.ad_accounts || [];
  };

  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Blot's friends.</h2>
      <p className="text-sm text-slate mb-6">Connect with the tools you use</p>

      <NotificationBanner notification={notification} />

      <IntegrationGroup title="Connected" items={connected} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Available" items={available} handlers={handlers} states={states} cols={3} />
      <IntegrationGroup title="Coming Soon" items={comingSoon} handlers={handlers} states={states} cols={3} />

      <PreConnectModal
        integration={preConnectModal}
        onContinue={(options) => startOAuth(preConnectModal, options)}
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
        onGoToCampaigns={() => { handleAccountSelected(); goToCampaigns(); }}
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
        onGoToAssets={() => { setShopifyHydrationOpen(false); openPanel("assets", { tab: "products" }); router.push("/home"); }}
      />

      <CanvaSyncModal
        isOpen={canvaSyncOpen}
        onClose={() => setCanvaSyncOpen(false)}
        canvaSync={canvaSync}
        onGoToAssets={() => { setCanvaSyncOpen(false); goToAssets(); }}
      />
    </div>
  );
}
