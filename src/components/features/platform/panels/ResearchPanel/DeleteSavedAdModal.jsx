"use client";

import { Modal, Button } from "@/components/ui";

/**
 * Confirm removing an ad from the saved library. "Don't ask again" persists the
 * choice, after which SavedLibrary deletes straight away and never opens this.
 *
 * Matches the delete-confirm pattern in HomeChatLibrary / ProductManagementPanel.
 */
export default function DeleteSavedAdModal({
  isOpen,
  brandName,
  dontAskAgain,
  onDontAskAgainChange,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Delete saved ad?"
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      <p className="text-slate mb-4">
        {brandName ? `The ${brandName} ad` : "This ad"} will be removed from your saved
        library. You can always find it again by searching.
      </p>
      <label className="flex items-center gap-2 mb-6 text-sm text-ink">
        <input
          type="checkbox"
          checked={dontAskAgain}
          onChange={(e) => onDontAskAgainChange(e.target.checked)}
          className="rounded border-slate/40 text-plum focus:ring-plum"
        />
        <span>Don&apos;t ask again</span>
      </label>
      <div className="flex gap-3 justify-end">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          Delete
        </Button>
      </div>
    </Modal>
  );
}
