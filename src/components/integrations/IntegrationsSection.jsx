import IntegrationCard from "./IntegrationCard";
import UnavailableIntegrationCard from "./UnavailableIntegrationCard";

export default function IntegrationsSection({
  title,
  integrations,
  connectedIntegrations,
  onConnect,
  onDisconnect,
  available = false,
}) {
  if (!integrations || integrations.length === 0) return null;

  return (
    <div className="mb-12 max-w-3xl">
      <div className="mb-6">
        <h2 className="text-xl font-light text-bg-dark">{title}</h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {integrations.map((integration) => {
          if (available) {
            const isConnected = connectedIntegrations[integration.id];
            return (
              <IntegrationCard
                key={integration.id}
                integration={integration}
                isConnected={isConnected}
                onConnect={onConnect}
                onDisconnect={onDisconnect}
              />
            );
          }
          return (
            <UnavailableIntegrationCard
              key={integration.id}
              integration={integration}
            />
          );
        })}
      </div>
    </div>
  );
}
