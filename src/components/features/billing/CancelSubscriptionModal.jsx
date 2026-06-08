"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Confirms canceling the Pro subscription on-platform (no Stripe portal redirect).
 * onConfirm should cancel and refresh; it throws on failure so the modal stays
 * open and surfaces the error.
 */
export default function CancelSubscriptionModal({ isOpen, onClose, onConfirm }) {
  const [loading, setLoading] = useState(false);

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
        Your Pro subscription ends now and you won't be billed again. Your plan
        credits are set to 0. Any purchased credits stay and never expire.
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
