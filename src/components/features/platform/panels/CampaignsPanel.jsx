"use client";

import { useState, useEffect } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import CampaignsContent from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsContent";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";

const STORAGE_KEY = "blot.campaigns.selectedAccountId";

export default function CampaignsPanel({ campaignId }) {
  const { navigateToCampaign, openPanel } = useWorkspace();
  const [selectedAccountId, setSelectedAccountId] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) setSelectedAccountId(stored);
  }, []);

  const handleSelectAccount = (id) => {
    setSelectedAccountId(id);
    if (typeof window !== "undefined" && id) {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  };

  if (campaignId) {
    return (
      <div className="flex flex-col h-full overflow-hidden pt-3 px-3">
        <div className="shrink-0 mb-3 px-1">
          <button
            type="button"
            onClick={() => openPanel("campaigns")}
            className="flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors"
            aria-label="Back to all campaigns"
          >
            <ArrowLeftIcon className="w-3 h-3" />
            Campaigns
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <CampaignDetailContent campaignId={campaignId} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Campaigns</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <CampaignsContent
          onSelectCampaign={navigateToCampaign}
          selectedAccountId={selectedAccountId}
          onSelectAccount={handleSelectAccount}
        />
      </div>
    </div>
  );
}
