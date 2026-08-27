"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { useCampaigns } from "@/hooks/campaign";
import DraftsTable from "@/components/features/ads/AdCampaign/CampaignsPage/DraftsTable";
import CampaignsEmptyState from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsEmptyState";
import DeletePlansModal from "../DeletePlansModal";
import { selectDrafts, sortDrafts, DEFAULT_SORT_DIR } from "./draftSelectors";

/**
 * The Drafts tab — every campaign being planned, Blot-built or hand-built,
 * before it reaches Meta. Once pushed, a campaign moves itself to On Meta,
 * where its live numbers are.
 *
 * Lifted out of the old Plans panel unchanged apart from losing its second tab:
 * "Pushed to Meta" duplicated the On Meta tab beside it, and a pushed plan's
 * record is still one click away from the campaign's own footer.
 */
export default function DraftsList({ onOpenDraft, onNewCampaign }) {
  const { campaigns, isLoading, deleteCampaigns } = useCampaigns();

  // Most recently edited first by default — matches the "Last edited" column.
  const [sort, setSort] = useState({ key: "plan_updated_at", dir: "desc" });
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showConfirm, setShowConfirm] = useState(false);
  // Ids captured when the confirm opens, so the modal count is stable.
  const [pendingIds, setPendingIds] = useState([]);

  const drafts = useMemo(() => sortDrafts(selectDrafts(campaigns), sort), [campaigns, sort]);

  const toggleSort = useCallback((key) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: DEFAULT_SORT_DIR[key] || "asc" },
    );
  }, []);

  // Drop selections for drafts that no longer exist (deleted, pushed, refetched).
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

  const handleConfirmDelete = useCallback(() => {
    // Close right away — the list updates optimistically, so there's nothing to
    // wait on. The DELETE runs in the background; if it fails, the hook rolls
    // the rows back into the list.
    setShowConfirm(false);
    setSelectedIds(new Set());
    deleteCampaigns(pendingIds);
    setPendingIds([]);
  }, [deleteCampaigns, pendingIds]);

  const selectedCount = selectedIds.size;

  return (
    <div className="flex flex-col h-full min-h-0">
      {selectedCount > 0 && (
        <div className="shrink-0 flex items-center justify-end gap-3 pb-2">
          <span className="text-xs text-slate">{selectedCount} selected</span>
          <button
            type="button"
            onClick={() => {
              setPendingIds([...selectedIds]);
              setShowConfirm(true);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-apricot-deep hover:text-apricot-deep/80 transition-colors"
          >
            <TrashIcon className="w-4 h-4" />
            Delete
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {isLoading ? (
          <div className="py-12 text-center">
            <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-slate">Loading drafts...</p>
          </div>
        ) : drafts.length === 0 ? (
          <CampaignsEmptyState
            variant="draftsEmpty"
            action={{ label: "New campaign", onClick: onNewCampaign }}
          />
        ) : (
          <DraftsTable
            drafts={drafts}
            onSelect={onOpenDraft}
            onPush={onOpenDraft}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleAll={toggleAll}
            sort={sort}
            onSort={toggleSort}
          />
        )}
      </div>

      <DeletePlansModal
        isOpen={showConfirm}
        count={pendingIds.length}
        onCancel={() => setShowConfirm(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
