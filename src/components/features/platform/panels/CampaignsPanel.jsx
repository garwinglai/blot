"use client";

import { useState, useEffect } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import CampaignsContent from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsContent";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";

const STORAGE_KEY = "blot.campaigns.selectedAccountId";

export default function CampaignsPanel({ campaignId, initialTab }) {
  const { navigateToCampaign, openPanel, openTick } = useWorkspace();
  const [selectedAccountId, setSelectedAccountId] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) setSelectedAccountId(stored);
  }, []);

  const handleSelectAccount = (id) => {
    setSelectedAccountId(id);
    if (typeof window !== "undefined" && id) {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  };

  // List stays mounted so navigating back from a campaign detail is instant
  // (no skeleton, no refetch, scroll/tab/filter preserved). Detail mounts only
  // when a campaign is selected, keyed by id so switching between campaigns
  // mounts a fresh detail — sidesteps known stale-state in CampaignDetailContent
  // (busy / pushBlocked flags, refreshedForRef cache).
  const showingDetail = Boolean(campaignId);

  return (
    <div className="relative h-full">
      <div
        className="absolute inset-0 flex flex-col overflow-hidden p-3"
        style={{ display: showingDetail ? "none" : "flex" }}
        aria-hidden={showingDetail}
      >
        {/* min-h matches the panel's absolute X close (top-3 right-3, 28px) so
            the title sits on its line, and pr-10 keeps anything added here clear
            of it. Same shape as PlanPanel's list header. */}
        <div className="flex items-center justify-between gap-2 mb-3 pl-1 pr-10 min-h-[28px]">
          <h2 className="text-lg font-semibold text-ink">Campaigns</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <CampaignsContent
            onSelectCampaign={navigateToCampaign}
            selectedAccountId={selectedAccountId}
            onSelectAccount={handleSelectAccount}
          />
        </div>
      </div>

      {showingDetail && (
        <div className="absolute inset-0 flex flex-col overflow-hidden pt-3">
          {/* The panel chrome row: the way out on the left, ContextPanel's close
              on the right. The close is absolutely positioned (top-3 right-3, a
              28px hit box), so this button is given the same 28px height and
              centred to sit on its line rather than 7px above it, and pr-9 keeps
              the label from ever running underneath it. */}
          <div className="shrink-0 mb-2 pl-3 pr-9">
            <button
              type="button"
              onClick={() => openPanel("campaigns", {})}
              className="inline-flex h-7 items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors"
              aria-label="Back to all campaigns"
            >
              <ArrowLeftIcon className="w-3 h-3" />
              Campaigns
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <CampaignDetailContent key={campaignId} campaignId={campaignId} initialTab={initialTab} navTick={openTick} />
          </div>
        </div>
      )}
    </div>
  );
}
