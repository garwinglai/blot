"use client";

import { useMetaCampaign } from "@/hooks";
import { formatCurrency, formatDate } from "../shared";
import PerformanceMetrics from "./PerformanceMetrics";
import HealthScoreBars from "./HealthScoreBars";
import DiagnosisActionsSection from "./DiagnosisActionsSection";
import EnrichedFunnel from "./EnrichedFunnel";
import TopSegments from "./TopSegments";
import DemographicsBreakdown from "./DemographicsBreakdown/index";
import LocationsBreakdown from "./LocationsBreakdown";
import CampaignHistoryLog from "../CampaignHistoryLog";

export default function OverviewTab({ campaign, datePreset, health, diagnoses, actions, onActionStatusChange }) {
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
      {health && <HealthScoreBars health={health} />}
      <DiagnosisActionsSection diagnoses={diagnoses} actions={actions} onStatusChange={onActionStatusChange} />
      <EnrichedFunnel health={health} />
      <TopSegments health={health} />
      <details className="group">
        <summary className="text-lg font-medium text-ink cursor-pointer select-none hover:text-ink/80">
          Demographics <span className="text-sm font-normal text-slate/40 group-open:hidden">▸</span>
        </summary>
        <div className="mt-4">
          <DemographicsBreakdown campaignId={campaign.id} datePreset={datePreset} />
        </div>
      </details>
      <details className="group">
        <summary className="text-lg font-medium text-ink cursor-pointer select-none hover:text-ink/80">
          Locations <span className="text-sm font-normal text-slate/40 group-open:hidden">▸</span>
        </summary>
        <div className="mt-4">
          <LocationsBreakdown campaignId={campaign.id} datePreset={datePreset} />
        </div>
      </details>
      <CampaignHistoryLog campaignId={campaign.id} />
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
