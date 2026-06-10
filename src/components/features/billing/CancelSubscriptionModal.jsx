"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { PLANS } from "@/lib/billing/creditConfig";
import { REFUND_WINDOW_DAYS, REFUND_MAX_USED_PCT } from "@/lib/billing/refundPolicy";

const REFUND_CREDIT_CAP = Math.round(PLANS.pro.monthlyGrant * REFUND_MAX_USED_PCT);

/**
 * Confirms canceling the Pro subscription on-platform (no Stripe portal redirect).
 * onConfirm should cancel and refresh; it throws on failure so the modal stays
 * open and surfaces the error.
 */
export default function CancelSubscriptionModal({ isOpen, onClose, onConfirm, periodEnd }) {
  const [loading, setLoading] = useState(false);
  const [refundState, setRefundState] = useState("idle"); // idle | sending | sent | error
  const [showPolicy, setShowPolicy] = useState(false);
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

  // Refunds are manual. This just sends us the request with the user's usage so
  // we can review it. We never reject here, so any send counts as "sent."
  const requestRefund = async () => {
    setRefundState("sending");
    try {
      const res = await fetch("/api/billing/refund-request", { method: "POST" });
      setRefundState(res.ok ? "sent" : "error");
    } catch {
      setRefundState("error");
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

      <div className="mt-5 pt-4 border-t border-silver/30 text-sm text-slate">
        {refundState === "sent" ? (
          <p>Thanks. We'll review your account and get back to you within 1 to 2 business days.</p>
        ) : refundState === "error" ? (
          <p>Couldn't send that just now. Email us at team@blot.dev and we'll sort it out.</p>
        ) : (
          <>
            <p>
              Want a refund instead?{" "}
              <button
                type="button"
                onClick={requestRefund}
                disabled={refundState === "sending"}
                className="text-plum hover:underline disabled:opacity-50"
              >
                {refundState === "sending" ? "Sending..." : "Request one"}
              </button>
              .{" "}
              <button
                type="button"
                onClick={() => setShowPolicy((v) => !v)}
                className="text-plum hover:underline"
              >
                {showPolicy ? "Hide details" : "Learn more"}
              </button>
            </p>
            {showPolicy ? (
              <p className="mt-2 text-xs text-slate leading-relaxed">
                Refunds are for early changes of heart. You're eligible within{" "}
                {REFUND_WINDOW_DAYS} days of your last payment and under{" "}
                {REFUND_CREDIT_CAP.toLocaleString()} credits used. Past that you can still
                request one and we'll review it personally.
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
