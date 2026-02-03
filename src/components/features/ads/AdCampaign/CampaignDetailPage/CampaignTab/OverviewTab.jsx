"use client";

import { useMetaCampaign } from "@/hooks";
import { formatCurrency, formatDate } from "../shared";
import PerformanceMetrics from "./PerformanceMetrics";
import FunnelMetrics from "./FunnelMetrics";
import DemographicsBreakdown from "./DemographicsBreakdown/index";
import LocationsBreakdown from "./LocationsBreakdown";

export default function OverviewTab({ campaign, datePreset }) {
  const { campaign: filteredCampaign, isLoading } = useMetaCampaign(campaign.id, { datePreset });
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
      <CampaignScheduleRow campaign={displayCampaign} />
      <PerformanceMetrics campaign={displayCampaign} />
      <FunnelMetrics campaign={displayCampaign} />
      <DemographicsBreakdown campaignId={campaign.id} datePreset={datePreset} />
      <LocationsBreakdown campaignId={campaign.id} datePreset={datePreset} />
    </div>
  );
}

function CampaignScheduleRow({ campaign }) {
  const budget = campaign.dailyBudget
    ? { amount: formatCurrency(campaign.dailyBudget), type: "Daily" }
    : campaign.lifetimeBudget
      ? { amount: formatCurrency(campaign.lifetimeBudget), type: "Lifetime" }
      : null;

  const start = formatDate(campaign.startTime);
  const isOngoing = !campaign.endTime;
  const remaining =
    campaign.budgetRemaining != null ? formatCurrency(campaign.budgetRemaining) : null;

  const items = [
    { label: isOngoing ? "Running since" : "Started", value: start },
    budget && { label: `${budget.type} budget`, value: budget.amount },
    remaining != null && { label: "Remaining", value: remaining },
  ].filter(Boolean);

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1">
          <span className="text-slate/80">{item.label}:</span>
          <span className="font-medium text-ink">{item.value}</span>
        </span>
      ))}
    </div>
  );
}
