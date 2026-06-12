"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import { ArrowLeftIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign";
import DraftsTable from "@/components/features/ads/AdCampaign/CampaignsPage/DraftsTable";
import CampaignsEmptyState from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsEmptyState";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";
import DeletePlansModal from "./DeletePlansModal";

// Plans are Blot-built campaigns that haven't been pushed to Meta yet.
const DRAFT_STATUSES = new Set(["planning", "draft", "approved", "creatives_approved"]);

export default function PlanPanel({ campaignId }) {
  const { openPanel, triggerNewChat, openConversation } = useWorkspace();
  const { campaigns: dbCampaigns, isLoading, deleteCampaigns } = useCampaigns();

  const drafts = useMemo(
    () =>
      dbCampaigns
        .filter((c) => !c.meta_campaign_id && DRAFT_STATUSES.has(c.status))
        // Most recently edited plan first — matches the "Last edited" column.
        .sort((a, b) => {
          const at = a.plan_updated_at || a.updated_at || a.created_at || "";
          const bt = b.plan_updated_at || b.updated_at || b.created_at || "";
          return bt < at ? -1 : bt > at ? 1 : 0;
        }),
    [dbCampaigns],
  );

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showConfirm, setShowConfirm] = useState(false);
  // Ids captured when the confirm opens, so the modal count is stable.
  const [pendingIds, setPendingIds] = useState([]);

  // Drop selections for plans that no longer exist (deleted, pushed, refetched).
  useEffect(() => {
    setSelectedIds((prev) => {
      const live = new Set(drafts.map((d) => d.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [drafts]);

  const toggleSelect = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelectedIds((prev) =>
      prev.size === drafts.length ? new Set() : new Set(drafts.map((d) => d.id)),
    );
  }, [drafts]);

  const openConfirm = useCallback(() => {
    setPendingIds([...selectedIds]);
    setShowConfirm(true);
  }, [selectedIds]);

  const handleConfirmDelete = useCallback(() => {
    // Close right away — the list updates optimistically, so there's nothing to
    // wait on. The DELETE runs in the background; if it fails, the hook rolls
    // the rows back into the list.
    setShowConfirm(false);
    setSelectedIds(new Set());
    deleteCampaigns(pendingIds);
    setPendingIds([]);
  }, [deleteCampaigns, pendingIds]);

  // Open a plan: show it in the panel AND switch the chat to the conversation
  // that carries it, so the user always has the right chat open for that plan.
  // conversation_id rides along on the campaigns list; if it's missing (older
  // rows, cache lag) we resolve it straight from the plan row as a fallback.
  const openPlan = useCallback(async (id) => {
    openPanel("plan", { campaignId: id });
    const cached = drafts.find((d) => d.id === id)?.conversation_id;
    let convId = cached || null;
    if (!convId) {
      try {
        const res = await fetch(`/api/campaigns/${id}/plan`);
        const data = await res.json();
        convId = data?.plan?.conversation_id || null;
      } catch (_) {
        convId = null;
      }
    }
    if (convId) openConversation(convId);
  }, [drafts, openPanel, openConversation]);
  const showingDetail = Boolean(campaignId);
  const selectedCount = selectedIds.size;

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
        {/* pr-10 keeps the Delete action clear of the panel's absolute X close
            button (top-3 right-3) so it sits to the LEFT of the X, not under it. */}
        <div className="flex items-center justify-between gap-2 mb-3 pl-1 pr-10 min-h-[28px]">
          <h2 className="text-lg font-semibold text-ink">Plan</h2>
          {selectedCount > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate">{selectedCount} selected</span>
              <button
                type="button"
                onClick={openConfirm}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-apricot-deep hover:text-apricot-deep/80 transition-colors"
              >
                <TrashIcon className="w-4 h-4" />
                Delete
              </button>
            </div>
          )}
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
            <DraftsTable
              drafts={drafts}
              onSelect={openPlan}
              onPush={openPlan}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onToggleAll={toggleAll}
            />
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
            <CampaignDetailContent key={campaignId} campaignId={campaignId} planView />
          </div>
        </div>
      )}

      <DeletePlansModal
        isOpen={showConfirm}
        count={pendingIds.length}
        onCancel={() => setShowConfirm(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
