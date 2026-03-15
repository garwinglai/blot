"use client";

import { useState } from "react";
import { CenteredLayout } from "@/components/layout";
import { useMetaCampaign } from "@/hooks";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import AdSetsTab from "./AdSetsTab";
import { AdsTab } from "./AdsTab";
import AssetsTab from "./AssetsTab";
import CampaignChat from "../CampaignChat";
import { CampaignLoadingState, CampaignErrorState } from "./CampaignDetailPageStates";

const WIDE_LAYOUT = "max-w-6xl";

export default function CampaignDetailPage({ campaignId, initialConversationId }) {
  const [activeTab, setActiveTab] = useState("campaign");
  const [datePreset, setDatePreset] = useState("maximum");
  const { campaign, accountStatus, isLoading, error } = useMetaCampaign(campaignId);

  if (isLoading) return <CampaignLoadingState maxWidth={WIDE_LAYOUT} />;
  if (error || !campaign) {
    return <CampaignErrorState maxWidth={WIDE_LAYOUT} error={error} campaignId={campaignId} />;
  }

  return (
    <CenteredLayout maxWidth={WIDE_LAYOUT} className="pt-8 !pb-0 h-[calc(100vh-4rem)] overflow-hidden">
      <div className="flex gap-6 h-full">
        {/* Left side: Campaign content with scrollable area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Sticky header and tabs */}
          <div className="sticky top-0 bg-paper z-10">
            <CampaignHeader campaign={campaign} accountStatus={accountStatus} />
            <CampaignTabs 
              activeTab={activeTab} 
              onTabChange={setActiveTab}
              datePreset={datePreset}
              onDatePresetChange={setDatePreset}
            />
          </div>
          
          {/* Scrollable tab content */}
          <div className="flex-1 overflow-y-auto pt-6 pb-8">
            {activeTab === "campaign" && <CampaignTab campaign={campaign} datePreset={datePreset} />}
            {activeTab === "adsets" && <AdSetsTab campaignId={campaign.id} datePreset={datePreset} />}
            {activeTab === "ads" && <AdsTab campaignId={campaign.id} datePreset={datePreset} />}
            {activeTab === "assets" && <AssetsTab campaignId={campaign.id} datePreset={datePreset} />}
          </div>
        </div>
        
        {/* Divider */}
        <div className="w-px bg-slate/15 shrink-0" />
        
        {/* Right side: Chat (full height) */}
        <div className="w-[400px] shrink-0">
          <CampaignChat campaign={campaign} initialConversationId={initialConversationId} />
        </div>
      </div>
    </CenteredLayout>
  );
}
