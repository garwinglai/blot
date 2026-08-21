"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import { ArrowLeftIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign";
import DraftsTable from "@/components/features/ads/AdCampaign/CampaignsPage/DraftsTable";
import CampaignsEmptyState from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsEmptyState";
import { isPushedToMeta } from "@/components/features/ads/AdCampaign/CampaignsPage/planStatus";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";
import PlanTabs from "./PlanTabs";
import DeletePlansModal from "./DeletePlansModal";

// Plans are every campaign Blot built. They stay in this list through their
// whole lifecycle — planning, pushed to Meta drafts, live, paused — so the user
// always has a record of every plan. Meta campaigns Blot didn't author
// (source "imported") live in the Campaigns panel, not here.
const isBlotPlan = (c) => c.source !== "imported";

// Per-column value getters for sorting. Last edited falls back through the
// timestamp chain the "Last edited" cell renders, so the sort matches the UI.
const SORT_VALUES = {
  status: (c) => (c.status || "").toLowerCase(),
  name: (c) => (c.name || "").toLowerCase(),
  plan_updated_at: (c) => c.plan_updated_at || c.updated_at || c.created_at || "",
};
// First click on a column uses its natural direction: newest-first for dates,
// A→Z for text.
const DEFAULT_DIR = { plan_updated_at: "desc", status: "asc", name: "asc" };

export default function PlanPanel({ campaignId }) {
  const { openPanel, triggerNewChat } = useWorkspace();
  const { campaigns: dbCampaigns, isLoading, deleteCampaigns } = useCampaigns();

  // Most recently edited plan first by default — matches the "Last edited" column.
  const [sort, setSort] = useState({ key: "plan_updated_at", dir: "desc" });

  const toggleSort = useCallback((key) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: DEFAULT_DIR[key] || "asc" },
    );
  }, []);

  // Two tabs, one list: a plan lives in Drafts until it exists on Meta, then it
  // moves to Pushed on its own. Nothing to toggle — the split is derived from
  // the plan's own state, so a push relocates the row on the next refetch.
  // Pushed is listed first because a plan that reached Meta is the one with
  // money on it, but Drafts stays the landing tab: a new user has drafts and no
  // pushed plans, and opening them onto an empty tab hides their own work.
  const [activeTab, setActiveTab] = useState("drafts");

  const { draftPlans, pushedPlans } = useMemo(() => {
    const getVal = SORT_VALUES[sort.key] || SORT_VALUES.plan_updated_at;
    const factor = sort.dir === "asc" ? 1 : -1;
    const sorted = dbCampaigns
      .filter(isBlotPlan)
      .sort((a, b) => {
        const av = getVal(a);
        const bv = getVal(b);
        return av < bv ? -1 * factor : av > bv ? 1 * factor : 0;
      });
    return {
      draftPlans: sorted.filter((c) => !isPushedToMeta(c)),
      pushedPlans: sorted.filter(isPushedToMeta),
    };
  }, [dbCampaigns, sort]);

  const drafts = activeTab === "pushed" ? pushedPlans : draftPlans;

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

  // Open a plan in the panel. The chat stays where it is — the plan's own header
  // carries an "Open chat" button, so resuming that thread is the user's call
  // rather than something a browse click does to them.
  const openPlan = useCallback((id) => {
    openPanel("plan", { campaignId: id });
  }, [openPanel]);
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
        <div className="flex items-center justify-between gap-2 mb-2 pl-1 pr-10 min-h-[28px]">
          <h2 className="text-lg font-semibold text-ink">Plans</h2>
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
        <div className="mb-3 pl-1">
          <PlanTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            tabs={[
              { id: "pushed", label: "Pushed to Meta", count: pushedPlans.length },
              { id: "drafts", label: "Drafts", count: draftPlans.length },
            ]}
          />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {isLoading ? (
            <div className="py-12 text-center">
              <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate">Loading plans...</p>
            </div>
          ) : drafts.length === 0 ? (
            <CampaignsEmptyState
              variant={activeTab === "pushed" ? "pushedEmpty" : "draftsEmpty"}
              action={
                activeTab === "pushed"
                  ? null
                  : { label: "Start a chat", onClick: () => triggerNewChat?.() }
              }
            />
          ) : (
            <DraftsTable
              drafts={drafts}
              onSelect={openPlan}
              onPush={openPlan}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onToggleAll={toggleAll}
              sort={sort}
              onSort={toggleSort}
            />
          )}
        </div>
      </div>

      {showingDetail && (
        <div className="absolute inset-0 flex flex-col overflow-hidden pt-3">
          {/* The panel chrome row: the way out on the left, ContextPanel's close
              on the right. The close is absolutely positioned (top-3 right-3, a
              28px hit box), so this button is given the same 28px height and
              centred to sit on its line rather than 7px above it, and pr-9 keeps
              the label from ever running underneath it. Matches CampaignsPanel —
              the two panels are the same chrome and must not drift. */}
          <div className="shrink-0 mb-2 pl-3 pr-9">
            <button
              type="button"
              onClick={() => openPanel("plan", {})}
              className="inline-flex h-7 items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors"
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
