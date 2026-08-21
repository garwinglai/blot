"use client";

import { useEffect } from "react";
import { preloadMetaAdSets, preloadMetaAds } from "@/hooks";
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
  // Warm the Ad Sets and Ads/Assets caches in the background the moment the
  // Campaign tab opens. The Campaign view renders instantly off the already-
  // loaded `campaign` prop, so these fetches don't block anything visible —
  // they just mean switching sub-tabs lands on data that's already there
  // instead of a spinner. Ads and Assets share one SWR key, so two preloads
  // cover all three remaining sub-tabs. Re-warms when the date range changes
  // (new key); SWR dedupes so this never double-fetches the active view.
  useEffect(() => {
    if (!campaign?.id) return;
    preloadMetaAdSets({ campaignId: campaign.id, datePreset });
    preloadMetaAds({ campaignId: campaign.id, datePreset });
  }, [campaign?.id, datePreset]);

  return (
    <div className="flex gap-4 @min-[560px]:gap-8 pt-2 pb-12">
      <CampaignSubNav views={VIEWS} active={activeView} onChange={onViewChange} />

      {/* @container so the tab bodies (breakdowns, cards, tables) measure their
          real width after the subnav, and reshape via @min-[...] as the panel drags. */}
      <div className="@container flex-1 min-w-0">
        {activeView === "campaign" && (
          <div className="space-y-8">
            {/* ⚠️ THE CAMPAIGN'S ON/OFF SWITCH USED TO SIT HERE AND HAS MOVED TO
                THE HEADER, beside the status pill it moves. It was only reachable
                from this one sub-view, so stopping a campaign from Ad Sets or Ads
                meant navigating back to find it — and its scope now reads off the
                campaign name and status it sits next to. The Ad Sets and Ads views
                still carry their own per-row switches, so every control is still
                beside the thing it acts on. */}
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
