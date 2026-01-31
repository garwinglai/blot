"use client";

import { useMetaCampaign } from "@/hooks";
import CampaignOverview from "./CampaignOverview";
import PerformanceMetrics from "./PerformanceMetrics";
import BudgetSchedule from "./BudgetSchedule";

export default function OverviewTab({ campaign, datePreset }) {
  // Fetch campaign with date-filtered insights
  const { campaign: filteredCampaign, isLoading } = useMetaCampaign(campaign.id, { datePreset });
  
  // Use filtered data for metrics, base campaign for static info
  const displayCampaign = filteredCampaign || campaign;

  if (isLoading) {
    return (
      <div className="py-8 text-center">
        <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate">Loading metrics...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <CampaignOverview campaign={displayCampaign} />
      <PerformanceMetrics campaign={displayCampaign} />
      <BudgetSchedule campaign={displayCampaign} />
    </div>
  );
}
