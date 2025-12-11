"use client";

import IntegrationCard from "./IntegrationCard";

export default function IntegrationsSection({
  figma,
  onFigmaConnect,
  onFigmaSync,
  connectedIntegrations,
  onShowDisconnectModal,
}) {
  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Blot's friends.</h2>
      <p className="text-sm text-slate mb-6">Connect with the tools you use</p>

      {/* Connected or Available */}
      {figma.isConnected ? (
        <div className="mb-8">
          <p className="text-xs text-slate mb-3 uppercase tracking-wide">Connected</p>
          <div className="grid grid-cols-2 gap-3">
            <IntegrationCard
              name="Figma"
              description="Extract colors, typography, and brand insights. Saves to your Brand Kit."
              logoSrc="/integrations/colour/figma_colour.png"
              status="connected"
              onSync={onFigmaSync}
              selectedFile={figma.selectedFile}
              lastSynced={figma.lastSynced}
              syncing={figma.syncing}
            />
          </div>
        </div>
      ) : (
        <div className="mb-8">
          <p className="text-xs text-slate mb-3 uppercase tracking-wide">Available</p>
          <div className="grid grid-cols-2 gap-3">
            <IntegrationCard
              name="Figma"
              description="Extract colors, typography, and brand insights. Saves to your Brand Kit."
              logoSrc="/integrations/colour/figma_colour.png"
              status="available"
              onConnect={onFigmaConnect}
            />
          </div>
        </div>
      )}

      {/* Coming Soon */}
      <div>
        <p className="text-xs text-slate mb-3 uppercase tracking-wide">Coming Soon</p>
        <div className="grid grid-cols-2 gap-3">
          <IntegrationCard
            name="Meta Ads"
            description="Analyze campaigns and optimize spend"
            logoSrc="/integrations/greyscale/meta_greyscale.png"
            status="coming_soon"
          />
          <IntegrationCard
            name="Google Ads"
            description="Track performance and conversions"
            logoSrc="/integrations/greyscale/google_greyscale.png"
            status="coming_soon"
          />
          <IntegrationCard
            name="LinkedIn"
            description="Organic posts and ad campaigns"
            logoSrc="/integrations/greyscale/linkedin_greyscale.png"
            status="coming_soon"
          />
          <IntegrationCard
            name="X"
            description="Organic posts and engagement"
            logoSrc="/integrations/greyscale/twitter_greyscale.png"
            status="coming_soon"
          />
        </div>
      </div>

      {/* Disconnect link - only show if there are connected integrations */}
      {connectedIntegrations.length > 0 && (
        <div className="mt-8 pt-4 border-t border-silver/30">
          <button
            onClick={onShowDisconnectModal}
            className="text-sm text-apricot hover:text-apricot/80 transition-colors"
          >
            Disconnect an account
          </button>
        </div>
      )}
    </div>
  );
}
