"use client";

import { Modal, Button } from "@/components/ui";

// Confirmation before deleting plans — destructive and not reversible, so we
// always confirm. count drives the singular/plural copy. The delete itself is
// optimistic (the list updates instantly), so this just closes on confirm.
export default function DeletePlansModal({ isOpen, count, onCancel, onConfirm }) {
  const noun = count === 1 ? "this plan" : `these ${count} plans`;

  return (
    <Modal isOpen={isOpen} onClose={onCancel} title={count === 1 ? "Delete plan?" : "Delete plans?"}>
      <div className="px-1">
        <p className="text-sm text-slate mb-5">
          Deleting {noun} removes the plan and its draft creatives for good. This can&apos;t be undone.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger-solid" size="sm" onClick={onConfirm}>
            {count === 1 ? "Delete" : `Delete ${count}`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
