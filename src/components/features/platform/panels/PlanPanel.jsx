"use client";

import { useMemo } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign";
import DraftsTable from "@/components/features/ads/AdCampaign/CampaignsPage/DraftsTable";
import CampaignsEmptyState from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsEmptyState";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";

// Plans are Blot-built campaigns that haven't been pushed to Meta yet.
const DRAFT_STATUSES = new Set(["planning", "draft", "approved", "creatives_approved"]);

export default function PlanPanel({ campaignId }) {
  const { openPanel, triggerNewChat } = useWorkspace();
  const { campaigns: dbCampaigns, isLoading } = useCampaigns();

  const drafts = useMemo(
    () => dbCampaigns.filter((c) => !c.meta_campaign_id && DRAFT_STATUSES.has(c.status)),
    [dbCampaigns],
  );

  const selectPlan = (id) => openPanel("plan", { campaignId: id });
  const showingDetail = Boolean(campaignId);

  return (
    <div className="relative h-full">
      {/* List stays mounted so navigating back from a plan detail is instant —
          no skeleton, no refetch. Detail mounts only when a plan is selected,
          keyed by id so switching plans mounts a fresh detail. */}
      <div
        className="absolute inset-0 flex flex-col overflow-hidden p-3"
        style={{ display: showingDetail ? "none" : "flex" }}
        aria-hidden={showingDetail}
      >
        <div className="flex items-center gap-2 mb-3 px-1">
          <h2 className="text-lg font-semibold text-ink">Plan</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {isLoading ? (
            <div className="py-12 text-center">
              <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate">Loading plans...</p>
            </div>
          ) : drafts.length === 0 ? (
            <CampaignsEmptyState
              variant="draftsEmpty"
              action={{ label: "Start a chat", onClick: () => triggerNewChat?.() }}
            />
          ) : (
            <DraftsTable drafts={drafts} onSelect={selectPlan} onPush={selectPlan} />
          )}
        </div>
      </div>

      {showingDetail && (
        <div className="absolute inset-0 flex flex-col overflow-hidden pt-3 px-3">
          <div className="shrink-0 mb-3 px-1">
            <button
              type="button"
              onClick={() => openPanel("plan", {})}
              className="flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors"
              aria-label="Back to all plans"
            >
              <ArrowLeftIcon className="w-3 h-3" />
              Plans
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <CampaignDetailContent key={campaignId} campaignId={campaignId} />
          </div>
        </div>
      )}
    </div>
  );
}
