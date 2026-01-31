"use client";

import { useState } from "react";
import Link from "next/link";
import { CenteredLayout } from "@/components/layout";
import { useMetaCampaign } from "@/hooks";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import AdSetsTable from "./AdSetsTable";
import { AdsTable } from "./AdsTable";
import CompetitorsTab from "./CompetitorsTab";
import CampaignChat from "./CampaignChat";

export default function CampaignDetailPage({ campaignId }) {
  const [activeTab, setActiveTab] = useState("campaign");
  const [datePreset, setDatePreset] = useState("maximum");
  // Base campaign data (doesn't refetch on date change)
  const { campaign, isLoading, error } = useMetaCampaign(campaignId);

  // Use wider layout for campaign detail page (more data to analyze)
  const wideLayout = "max-w-6xl";

  if (isLoading) {
    return (
      <CenteredLayout maxWidth={wideLayout}>
        <div className="py-12 text-center">
          <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate">Loading campaign...</p>
        </div>
      </CenteredLayout>
    );
  }

  if (error || !campaign) {
    return (
      <CenteredLayout maxWidth={wideLayout}>
        <div className="py-12 text-center">
          <p className="text-red-600 mb-2">{error || "Campaign not found"}</p>
          <p className="text-sm text-slate/70 mb-6">Campaign ID: {campaignId}</p>
          <Link href="/ads/campaign" className="text-plum hover:underline">
            Back to campaigns
          </Link>
        </div>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout maxWidth={wideLayout}>
      <div className="flex gap-6 h-[calc(100vh-6rem)]">
        {/* Left side: Campaign content with scrollable area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Sticky header and tabs */}
          <div className="sticky top-0 bg-paper z-10">
            <CampaignHeader campaign={campaign} />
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
            {activeTab === "adsets" && <AdSetsTable campaignId={campaign.id} datePreset={datePreset} />}
            {activeTab === "ads" && <AdsTable campaignId={campaign.id} datePreset={datePreset} />}
            {activeTab === "competitors" && <CompetitorsTab />}
          </div>
        </div>
        
        {/* Divider */}
        <div className="w-px bg-slate/15 shrink-0" />
        
        {/* Right side: Chat (full height) */}
        <div className="w-[320px] shrink-0">
          <CampaignChat campaign={campaign} />
        </div>
      </div>
    </CenteredLayout>
  );
}
