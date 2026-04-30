"use client";

import ObjectiveCard from "../CampaignTab/ObjectiveCard";
import PerformanceMetrics from "../CampaignTab/PerformanceMetrics";
import AdSetsTab from "../AdSetsTab";
import { AdsTab } from "../AdsTab";
import AssetsTab from "../AssetsTab";
import CampaignSubNav from "./CampaignSubNav";
import MetaSettingsCard from "./MetaSettingsCard";

const VIEWS = [
  { id: "campaign", label: "Campaign" },
  { id: "adsets", label: "Ad Sets" },
  { id: "ads", label: "Ads" },
  { id: "assets", label: "Assets" },
];

export default function CampaignTabView({ campaign, datePreset, activeView, onViewChange }) {
  return (
    <div className="flex gap-8 pb-12">
      <CampaignSubNav views={VIEWS} active={activeView} onChange={onViewChange} />

      <div className="flex-1 min-w-0">
        {activeView === "campaign" && (
          <div className="space-y-8">
            <ObjectiveCard campaign={campaign} />
            <PerformanceMetrics campaign={campaign} />
            <MetaSettingsCard campaign={campaign} />
          </div>
        )}
        {activeView === "adsets" && <AdSetsTab campaignId={campaign.id} datePreset={datePreset} />}
        {activeView === "ads" && <AdsTab campaignId={campaign.id} datePreset={datePreset} />}
        {activeView === "assets" && <AssetsTab campaignId={campaign.id} datePreset={datePreset} />}
      </div>
    </div>
  );
}
