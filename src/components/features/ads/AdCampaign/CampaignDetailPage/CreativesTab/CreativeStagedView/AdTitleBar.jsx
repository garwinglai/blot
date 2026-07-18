"use client";

import { useCallback, useState } from "react";
import { mutate as globalMutate } from "swr";
import { TrashIcon } from "@heroicons/react/24/outline";
import { Modal, Button } from "@/components/ui";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";
import { buildAdName } from "@/lib/ads/plan/naming";

/**
 * Title row for a focused ad: the editable ad name on the left, action buttons
 * on the right. "Regenerate ad" is passed in as `children` (only the started
 * preview has it); the trash button is built in here so EVERY ad — full or
 * empty — can be removed. Delete opens a confirm modal first, since it drops
 * the ad for good.
 *
 * Shared by CreativePreviewArea (started ads) and CreativeEmptyPane (unstarted
 * boxes) so both surfaces carry the same rename + delete affordances.
 */
export default function AdTitleBar({ creative, planId, onDeleteAd = null, readOnly = false, children = null }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Rename the ad — writes name_override via the cohort-draft rows endpoint,
  // then pushes the fresh draft into the SWR cache (same key useFieldSaver
  // settles) so the nav + title update immediately.
  const handleRenameAd = useCallback(async (next) => {
    if (!planId || creative?.ad_index == null) return;
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${creative.ad_index}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: "name_override", value: next }),
      });
      if (!res.ok) return;
      const { draft } = await res.json();
      if (typeof planId === "string") {
        globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
      }
    } catch (err) {
      console.error("[rename-ad]", err?.message);
    }
  }, [planId, creative?.ad_index]);

  const handleConfirmDelete = useCallback(async () => {
    if (creative?.ad_index == null || !onDeleteAd) return;
    setDeleting(true);
    try {
      await onDeleteAd(creative.ad_index);
      setConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  }, [creative?.ad_index, onDeleteAd]);

  return (
    <div className="shrink-0 px-4 pt-3 pb-1 min-w-0 flex items-center justify-between gap-3">
      <InlineNameEditor
        value={buildAdName(creative)}
        onCommit={handleRenameAd}
        canEdit={!readOnly}
        ariaLabel="Rename ad"
        textClassName="text-[13px] font-semibold text-ink"
        inputClassName="text-[13px] font-semibold text-ink w-full max-w-xs"
      />
      {!readOnly && (children || onDeleteAd) && (
        <div className="shrink-0 flex items-center gap-2">
          {children}
          {onDeleteAd && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              aria-label="Delete ad"
              title="Delete ad"
              className="inline-flex items-center justify-center w-7 h-7 rounded-full text-slate hover:text-apricot hover:bg-apricot/10 transition-colors"
            >
              <TrashIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      <Modal isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} title="Delete this ad?">
        <p className="text-sm text-slate mb-6 text-center">
          &quot;{buildAdName(creative)}&quot; will be removed from this campaign. This can&apos;t be undone.
        </p>
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setConfirmOpen(false)} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger-solid" className="flex-1" onClick={handleConfirmDelete} loading={deleting}>
            Delete ad
          </Button>
        </div>
      </Modal>
    </div>
  );
}
