"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { CanvasStudio } from "@/components/features/canvas";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * The Canvas image editor, hosted as a full-screen modal. Opened on demand via
 * openCanvasModal — from the Assets "Edit" action (edits a library asset) and
 * from a chat creative's "Edit" button (commits the result back onto the card).
 *
 * Mounted once at the layout level. Keying CanvasStudio on the source identity
 * remounts it cleanly each time a new image is opened so sessions never bleed.
 *
 * z-50 matches the shared Modal primitive: the AssetPickerModal opened from
 * inside the studio ("Add image") portals to the body after this one, so at
 * equal z-index it stacks on top.
 */
export default function CanvasModal() {
  const { canvasModal, closeCanvasModal } = useWorkspace();
  const open = !!canvasModal;

  // Lock body scroll while open. No Escape-to-close here: the studio uses Escape
  // to cancel an in-progress crop, and closing the whole editor on the same key
  // would be a surprise mid-edit. The X button is the explicit close.
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open) return null;

  // "Editing" (isolated, commit-back) covers both a chat creative and an ad's
  // image from the Creatives editor. Either shows the Update-creative flow.
  const editing = !!(canvasModal.chatEdit || canvasModal.adEdit);
  const seedKey = editing
    ? `edit:${canvasModal.chatEdit?.entryId
        || (canvasModal.adEdit
              ? `ad:${canvasModal.adEdit.planId}:${canvasModal.adEdit.adIndex}:${canvasModal.adEdit.cardIndex ?? "asset"}`
              : null)
        || canvasModal.imageUrl
        || "creative"}`
    : canvasModal.assetId || canvasModal.imageUrl || "blank";

  const content = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      {/* Dim backdrop — not click-to-close, so an accidental click outside the
          editor never throws away an in-progress edit. */}
      <div className="absolute inset-0 bg-coal/70 backdrop-blur-sm" />

      <div className="relative w-full max-w-6xl h-[88vh] bg-paper rounded-2xl shadow-xl border border-silver/30 overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={closeCanvasModal}
          className="absolute top-3 right-3 z-10 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
          aria-label="Close canvas"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
        <div className="flex-1 min-h-0">
          <CanvasStudio
            key={seedKey}
            seedImageUrl={canvasModal.imageUrl}
            seedAssetId={canvasModal.assetId}
            chatEdit={canvasModal.chatEdit || null}
            adEdit={canvasModal.adEdit || null}
            proposalEdit={canvasModal.proposalEdit || null}
            onClose={closeCanvasModal}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : null;
}
