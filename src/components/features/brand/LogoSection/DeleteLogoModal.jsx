"use client";

import { Modal, Button } from "@/components/ui";

/**
 * Confirm removing the brand logo. Deleting takes the file out of Assets too,
 * so the copy says that plainly.
 *
 * Matches the delete-confirm pattern in DeleteSavedAdModal / HomeChatLibrary.
 */
export default function DeleteLogoModal({ isOpen, fileName, isDeleting, onConfirm, onCancel }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Delete logo?"
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      <p className="text-slate mb-6">
        {fileName ? `"${fileName}"` : "Your logo"} will be removed from your brand kit and
        your assets. Blot will stop putting it on new ads. You can upload another one
        any time.
      </p>
      <div className="flex gap-3 justify-end">
        <Button variant="ghost" onClick={onCancel} disabled={isDeleting}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={isDeleting}>
          Delete
        </Button>
      </div>
    </Modal>
  );
}
