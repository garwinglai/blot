"use client";

import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import CampaignsContent from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsContent";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";

export default function CampaignsPanel({ campaignId }) {
  const { navigateToCampaign, openPanel } = useWorkspace();

  if (campaignId) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="shrink-0 px-4 pt-4">
          <button
            type="button"
            onClick={() => openPanel("campaigns")}
            className="flex items-center gap-1.5 text-sm text-slate hover:text-ink transition-colors"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            All Campaigns
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4">
          <CampaignDetailContent campaignId={campaignId} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto px-4 pt-6">
      <CampaignsContent onSelectCampaign={navigateToCampaign} />
    </div>
  );
}
