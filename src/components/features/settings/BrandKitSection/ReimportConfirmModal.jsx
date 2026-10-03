"use client";

import { Modal, Button } from "@/components/ui";

/**
 * Asked before a website re-import runs over a brand kit that already has data.
 * The scan replaces every field the owner has not locked, so they get one
 * chance to lock what they want to keep.
 */
export default function ReimportConfirmModal({ isOpen, onConfirm, onCancel }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Re-analyze your website?"
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      <p className="text-slate mb-6">
        Re-analyzing replaces everything you have not locked, Business Context included. Lock anything you
        want to keep, then re-analyze.
      </p>
      <div className="flex gap-3 justify-end">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" onClick={onConfirm}>
          Re-analyze
        </Button>
      </div>
    </Modal>
  );
}
