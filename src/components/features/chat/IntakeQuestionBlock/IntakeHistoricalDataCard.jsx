"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import MetaConnectPrompt from "./MetaConnectPrompt";
import CampaignSelector from "./CampaignSelector";
import IntakeFooter from "./IntakeFooter";

/**
 * Step 3: Historical ad data.
 * Uses prefetched campaign data from parent (fetched on wizard mount).
 * Refresh button lets user manually re-fetch if data is stale.
 */
export default function IntakeHistoricalDataCard({
  previousData, onSelect, onSkip, onPrev, disabled, suggestedObjective,
  prefetchedPhase, prefetchedCampaigns, onRefresh,
}) {
  if (prefetchedPhase === "loading") {
    return <div className="py-4 text-center text-[13px] text-slate/50">Loading campaign history...</div>;
  }

  if (prefetchedPhase === "no_integration") {
    return <MetaConnectPrompt onRetry={onRefresh} onSkip={onSkip} onPrev={onPrev} disabled={disabled} />;
  }

  if (prefetchedPhase === "no_campaigns") {
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-slate/15 p-3">
          <div className="flex items-center justify-between">
            <p className="text-[13px] text-ink font-medium">No past campaign data found</p>
            <RefreshButton onRefresh={onRefresh} />
          </div>
          <p className="text-[12px] text-ink/60 mt-1">
            No worries -- Blot will use industry benchmarks to plan your campaign.
          </p>
        </div>
        <IntakeFooter onBack={onPrev} onContinue={onSkip} continueLabel="Continue" disabled={disabled} />
      </div>
    );
  }

  return (
    <CampaignSelector
      campaigns={prefetchedCampaigns}
      previousIds={previousData?.selectedCampaigns?.map((c) => c.id)}
      previousAovOverride={previousData?.aovOverride || null}
      suggestedObjective={suggestedObjective}
      onSelect={onSelect}
      onSkip={onSkip}
      onPrev={onPrev}
      disabled={disabled}
      onRefresh={onRefresh}
    />
  );
}

function RefreshButton({ onRefresh }) {
  return (
    <button type="button" onClick={onRefresh}
      className="flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors">
      <ArrowPathIcon className="w-3 h-3" />
      Refresh
    </button>
  );
}
