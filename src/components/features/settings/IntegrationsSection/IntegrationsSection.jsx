"use client";

import useIntegrationActions from "./useIntegrationActions";
import IntegrationGroup from "./IntegrationGroup";
import IntegrationSetupModal from "./IntegrationSetupModal";
import PreConnectModal from "./PreConnectModal";
import NotificationBanner from "./NotificationBanner";
import AdAccountSelectorModal from "./AdAccountSelectorModal";

export default function IntegrationsSection() {
  const {
    connected,
    available,
    comingSoon,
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
  } = useIntegrationActions();

  const handlers = { 
    onConnect: handleConnect, 
    onDisconnect: handleDisconnect, 
    onSync: handleSync, 
    onSetup: setActiveSetup,
    onSelectAccount: setAccountSelector,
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
      <IntegrationGroup title="Available" items={available} handlers={handlers} states={states} />
      <IntegrationGroup title="Coming Soon" items={comingSoon} handlers={handlers} states={states} cols={3} />

      <PreConnectModal
        integration={preConnectModal}
        onContinue={(options) => startOAuth(preConnectModal, options)}
        onClose={() => setPreConnectModal(null)}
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
        onClose={() => setAccountSelector(null)}
      />
    </div>
  );
}
