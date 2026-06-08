"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Confirms canceling the Pro subscription on-platform (no Stripe portal redirect).
 * onConfirm should cancel and refresh; it throws on failure so the modal stays
 * open and surfaces the error.
 */
export default function CancelSubscriptionModal({ isOpen, onClose, onConfirm, periodEnd }) {
  const [loading, setLoading] = useState(false);
  const endsOn = periodEnd
    ? new Date(periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
    : null;

  const handleCancel = async () => {
    setLoading(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      alert(err.message || "Couldn't cancel subscription.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      title="Cancel subscription"
      showCloseButton
    >
      <p className="text-sm text-slate mb-5">
        You'll keep Pro and your remaining credits {endsOn ? `until ${endsOn}` : "until the end of your current billing period"}.
        After that you won't be billed again and you'll move to the free plan.
        Purchased credits always stay.
      </p>
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onClose} disabled={loading}>
          Keep subscription
        </Button>
        <Button variant="danger" loading={loading} onClick={handleCancel}>
          Cancel subscription
        </Button>
      </div>
    </Modal>
  );
}
