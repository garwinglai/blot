"use client";

import ObjectiveCard from "../CampaignTab/ObjectiveCard";
import PerformanceMetrics from "../CampaignTab/PerformanceMetrics";
import DemographicsBreakdown from "../CampaignTab/DemographicsBreakdown";
import GeographicBreakdown from "../CampaignTab/GeographicBreakdown";
import { TrendChart } from "../shared";
import AdSetsTab from "../AdSetsTab";
import { AdsTab } from "../AdsTab";
import AssetsTab from "../AssetsTab";
import CampaignSubNav from "./CampaignSubNav";
import MetaSettingsCard from "./MetaSettingsCard";
import DeliveryBanner from "./DeliveryBanner";

const VIEWS = [
  { id: "campaign", label: "Campaign" },
  { id: "adsets", label: "Ad Sets" },
  { id: "ads", label: "Ads" },
  { id: "assets", label: "Assets" },
];

export default function CampaignTabView({ campaign, datePreset, activeView, onViewChange, accountStatus }) {
  return (
    <div className="flex gap-4 @min-[560px]:gap-8 pt-5 pb-12">
      <CampaignSubNav views={VIEWS} active={activeView} onChange={onViewChange} />

      {/* @container so the tab bodies (breakdowns, cards, tables) measure their
          real width after the subnav, and reshape via @min-[...] as the panel drags. */}
      <div className="@container flex-1 min-w-0">
        {activeView === "campaign" && (
          <div className="space-y-8">
            {/* The campaign's on/off switch lives in the header, beside the
                status pill, so it's reachable from every sub-view. Ad Sets and
                Ads keep their own per-row switches, so every control still
                sits beside the thing it acts on. */}
            <DeliveryBanner campaign={campaign} accountStatus={accountStatus} />
            <ObjectiveCard campaign={campaign} />
            {/* Open by default here, unlike Ad Sets and Ads. This view IS the
                overview — the trend is what someone came to the Campaign tab to
                read, and nothing is waiting underneath it. On the other two the
                chart sits on top of a table people came for, so there it
                starts out of the way. */}
            <TrendChart objectId={campaign.id} level="campaign" datePreset={datePreset} defaultOpen />
            <PerformanceMetrics campaign={campaign} />
            <DemographicsBreakdown campaignId={campaign.id} datePreset={datePreset} objective={campaign.objective} />
            <GeographicBreakdown campaignId={campaign.id} datePreset={datePreset} objective={campaign.objective} />
            <MetaSettingsCard campaign={campaign} />
          </div>
        )}
        {activeView === "adsets" && <AdSetsTab campaignId={campaign.id} datePreset={datePreset} objective={campaign.objective} />}
        {activeView === "ads" && <AdsTab campaignId={campaign.id} datePreset={datePreset} objective={campaign.objective} />}
        {activeView === "assets" && <AssetsTab campaignId={campaign.id} datePreset={datePreset} />}
      </div>
    </div>
  );
}
