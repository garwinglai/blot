"use client";

import { Modal, Button } from "@/components/ui";

/**
 * Confirm removing an ad set.
 *
 * ⚠️ THE ADS GO WITH IT, so the copy counts them. Removing a set used to be an
 * instant, unconfirmed click that quietly re-homed its ads under a neighbour;
 * now it deletes them, and a delete this size should never be one click away
 * with nothing said. The count is the whole point of the sentence — "and its 3
 * ads" is what stops someone clicking through out of habit.
 */
export default function RemoveAdSetModal({ isOpen, name, adCount = 0, isRemoving, error, onConfirm, onCancel }) {
  const ads = adCount === 1 ? "1 ad" : `${adCount} ads`;
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Remove this ad set?"
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      <p className="text-slate mb-6">
        {name ? <span className="text-ink font-medium">{name}</span> : "This ad set"}
        {adCount > 0
          ? ` and its ${ads} will be deleted. The copy and images in them go too, and that can't be undone.`
          : " will be deleted."}
        {" "}The budget splits evenly across the ad sets that are left.
      </p>
      {error && (
        // The dialog stays open on a failed delete, so the reason belongs in it —
        // a closed dialog over an ad set that is still there reads as success.
        <p className="mb-4 text-[13px] text-apricot-deep">{error}</p>
      )}
      <div className="flex gap-3 justify-end">
        <Button variant="ghost" onClick={onCancel} disabled={isRemoving}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={isRemoving}>
          Remove
        </Button>
      </div>
    </Modal>
  );
}
