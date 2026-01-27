"use client";

import useIntegrationActions from "./useIntegrationActions";
import IntegrationGroup from "./IntegrationGroup";
import IntegrationSetupModal from "./IntegrationSetupModal";
import PreConnectModal from "./PreConnectModal";
import NotificationBanner from "./NotificationBanner";

export default function IntegrationsSection() {
  const {
    connected,
    available,
    comingSoon,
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
  } = useIntegrationActions();

  const handlers = { onConnect: handleConnect, onDisconnect: handleDisconnect, onSync: handleSync, onSetup: setActiveSetup };
  const states = { syncing, connecting, disconnecting };

  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Blot's friends.</h2>
      <p className="text-sm text-slate mb-6">Connect with the tools you use</p>

      <NotificationBanner notification={notification} />

      <IntegrationGroup title="Connected" items={connected} handlers={handlers} states={states} />
      <IntegrationGroup title="Available" items={available} handlers={handlers} states={states} />
      <IntegrationGroup title="Coming Soon" items={comingSoon} handlers={handlers} states={states} />

      <PreConnectModal
        integration={preConnectModal}
        onContinue={() => startOAuth(preConnectModal)}
        onClose={() => setPreConnectModal(null)}
      />

      <IntegrationSetupModal
        integration={activeSetup}
        onClose={() => setActiveSetup(null)}
        onRefresh={() => handleSync(activeSetup)}
        syncing={syncing[activeSetup?.id]}
      />
    </div>
  );
}
