"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import AlertMessage from "@/components/ui/AlertMessage";
import IntegrationsSection from "@/components/integrations/IntegrationsSection";
import { useIntegrations } from "@/hooks/useIntegrations";
import {
  MVP_INTEGRATIONS,
  LAUNCHING_SOON_INTEGRATIONS,
  IN_THE_WORKS_INTEGRATIONS,
} from "@/constants/integrations";

const INFO_ITEMS = [
  { label: "Secure connection", text: "all integrations use OAuth 2.0 and top industry protocols." },
  { label: "Data privacy", text: "we only ever request necessary permissions for your selected features." },
  { label: "Easy management", text: "connect or disconnect platforms anytime from this page." },
];

export default function IntegrationsPage() {
  const {
    connectedIntegrations,
    loading,
    message,
    handleConnect,
    handleDisconnect,
  } = useIntegrations();

  if (loading) {
    return (
      <BackdashPageContainer>
        <div className="flex items-center justify-center py-20">
          <div className="text-neutral-dark">Loading integrations...</div>
        </div>
      </BackdashPageContainer>
    );
  }

  return (
    <BackdashPageContainer>
      <AlertMessage type={message.type} message={message.text} />

      <PageHeader
        title="Integrations"
        subtitle="Connect platforms to access the full benefit of Blot's advertising and branding capabilities."
        infoItems={INFO_ITEMS}
      />

      <IntegrationsSection
        title="Available integrations"
        integrations={MVP_INTEGRATIONS}
        connectedIntegrations={connectedIntegrations}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        available={true}
      />

      <IntegrationsSection
        title="Coming soon"
        integrations={LAUNCHING_SOON_INTEGRATIONS}
      />

      <IntegrationsSection
        title="In the works"
        integrations={IN_THE_WORKS_INTEGRATIONS}
      />
    </BackdashPageContainer>
  );
}
