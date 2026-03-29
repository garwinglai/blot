"use client";

import { useState } from "react";
import { useMetaCampaign, useCampaignHealth } from "@/hooks";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import AdSetsTab from "./AdSetsTab";
import { AdsTab } from "./AdsTab";
import AssetsTab from "./AssetsTab";
import { CampaignLoadingState, CampaignErrorState } from "./CampaignDetailPageStates";

export default function CampaignDetailContent({ campaignId }) {
  const [activeTab, setActiveTab] = useState("campaign");
  const [datePreset, setDatePreset] = useState("maximum");
  const { campaign, accountStatus, isLoading, error } = useMetaCampaign(campaignId);
  const { health, compositeHealth, diagnoses, actions, mutate: refreshHealth } = useCampaignHealth(campaignId);

  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Loading campaign...</p>
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="py-12 text-center">
        <p className="text-red-600 mb-2">Failed to load campaign</p>
        <p className="text-sm text-slate">{error || `Campaign ${campaignId} not found`}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="sticky top-0 bg-paper/70 z-10">
        <CampaignHeader campaign={campaign} accountStatus={accountStatus} healthStatus={compositeHealth} />
        <CampaignTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          datePreset={datePreset}
          onDatePresetChange={setDatePreset}
        />
      </div>
      <div className="flex-1 overflow-y-auto pt-6 pb-8">
        {activeTab === "campaign" && <CampaignTab campaign={campaign} datePreset={datePreset} health={health} diagnoses={diagnoses} actions={actions} onActionStatusChange={refreshHealth} />}
        {activeTab === "adsets" && <AdSetsTab campaignId={campaign.id} datePreset={datePreset} />}
        {activeTab === "ads" && <AdsTab campaignId={campaign.id} datePreset={datePreset} />}
        {activeTab === "assets" && <AssetsTab campaignId={campaign.id} datePreset={datePreset} />}
      </div>
    </div>
  );
}
