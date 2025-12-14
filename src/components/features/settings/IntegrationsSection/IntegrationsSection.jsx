"use client";

import IntegrationCard from "./IntegrationCard";

export default function IntegrationsSection() {
  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Blot's friends.</h2>
      <p className="text-sm text-slate mb-6">Connect with the tools you use</p>

      {/* Coming Soon */}
      <div>
        <p className="text-xs text-slate mb-3 uppercase tracking-wide">Coming Soon</p>
        <div className="grid grid-cols-2 gap-3">
          <IntegrationCard
            name="Figma"
            description="Extract colors, typography, and brand insights"
            logoSrc="/integrations/greyscale/figma_greyscale.png"
            status="coming_soon"
          />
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
    </div>
  );
}
