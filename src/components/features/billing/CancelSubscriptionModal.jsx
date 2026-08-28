"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { PLANS } from "@/lib/billing/creditConfig";
import { REFUND_WINDOW_DAYS, REFUND_MAX_USED_PCT } from "@/lib/billing/refundPolicy";

/**
 * Cancel / refund flow for a paid subscription (no Stripe portal redirect).
 *
 * Two views: plain cancel (keep credits until period end, no money back) and a
 * refund request. Requesting a refund ALSO cancels the subscription, so it's a
 * confirmation step that captures why, warns it cancels, and shows the policy.
 * onConfirm cancels; onChanged refreshes billing after a refund request.
 */
export default function CancelSubscriptionModal({ isOpen, onClose, onConfirm, onChanged, periodEnd, plan = "pro", monthlyGrant, initialMode = "cancel", refundRequested = false }) {
  // Plan-aware label + credit cap, so a Light subscriber sees "Light" and their
  // real 10%-of-1,000 cap (not the hardcoded Pro numbers).
  const planLabel = PLANS[plan]?.label || "your plan";
  const grant = monthlyGrant && monthlyGrant > 0 ? monthlyGrant : PLANS[plan]?.monthlyGrant || PLANS.pro.monthlyGrant;
  const refundCreditCap = Math.round(grant * REFUND_MAX_USED_PCT);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState(initialMode); // cancel | refund
  const [refundState, setRefundState] = useState("idle"); // idle | sending | sent | error
  const [reason, setReason] = useState("");

  // Open in whichever view the caller asked for (cancel from "Manage subscription",
  // refund from the Pro card's "Request a refund"), and re-sync each time it opens.
  useEffect(() => {
    if (isOpen) setMode(initialMode);
  }, [isOpen, initialMode]);

  const endsOn = periodEnd
    ? new Date(periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
    : null;

  const busy = loading || refundState === "sending";

  const close = () => {
    if (busy) return;
    onClose();
    // Reset after the close animation so the next open starts fresh.
    setTimeout(() => { setMode(initialMode); setRefundState("idle"); setReason(""); }, 200);
  };

  const handleCancel = async () => {
    setLoading(true);
    try {
      await onConfirm();
      close();
    } catch (err) {
      alert(err.message || "Couldn't cancel subscription.");
    } finally {
      setLoading(false);
    }
  };

  // Refunds are manual, but the request cancels the subscription and emails us the
  // reason + usage. We never reject here — the founder reviews and decides.
  const requestRefund = async () => {
    setRefundState("sending");
    try {
      const res = await fetch("/api/billing/refund-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (res.ok) {
        setRefundState("sent");
        onChanged?.();
      } else {
        setRefundState("error");
      }
    } catch {
      setRefundState("error");
    }
  };

  const title = refundState === "sent"
    ? "Request received"
    : mode === "refund"
      ? (refundRequested ? "Refund requested" : "Request a refund")
      : "Cancel subscription";

  return (
    <Modal isOpen={isOpen} onClose={close} title={title} showCloseButton>
      {refundState === "sent" ? (
        <p className="text-sm text-slate">
          Thanks. We'll review your refund within 1 to 2 business days and email you.
          If it's approved, your {planLabel} plan and monthly plan credits end then. Your purchased credits stay.
        </p>
      ) : mode === "refund" && refundRequested ? (
        <p className="text-sm text-slate">
          You've already requested a refund. We're reviewing it and will email you within 1 to 2
          business days. If it's approved, your {planLabel} plan and monthly plan credits end then.
          Your purchased credits stay.
        </p>
      ) : mode === "refund" ? (
        <>
          <p className="text-sm text-slate mb-4">
            Requesting a refund stops your subscription from renewing. If we approve it, your
            {" "}{planLabel} plan and monthly plan credits end right away. Your purchased credits always stay.
          </p>

          <div className="rounded-lg bg-coal/5 p-3 text-xs text-slate leading-relaxed mb-4">
            <span className="font-medium text-ink">Refund eligibility.</span>{" "}
            Within {REFUND_WINDOW_DAYS} days of your last payment and under {refundCreditCap.toLocaleString()} credits used.
            Past that you can still request one and we'll review it personally.
          </div>

          <label className="block text-xs text-slate mb-1.5">Tell us why you're leaving (optional)</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="What made you decide to go?"
            className="w-full rounded-xl border border-silver/40 px-3 py-2.5 text-sm text-ink outline-none focus:border-plum/50 transition-colors resize-none"
          />

          {refundState === "error" ? (
            <p className="mt-2 text-xs text-apricot-deep">Couldn't complete that just now. Email us at team@blot.dev and we'll sort it out.</p>
          ) : null}

          <div className="flex gap-2 justify-end mt-4">
            <Button variant="ghost" onClick={() => setMode("cancel")} disabled={busy}>
              Back
            </Button>
            <Button variant="danger" loading={refundState === "sending"} onClick={requestRefund}>
              Request refund
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-slate mb-5">
            You'll keep {planLabel} and your remaining credits {endsOn ? `until ${endsOn}` : "until the end of your current billing period"}.
            After that you won't be billed again and you'll move to the free plan.
            Purchased credits always stay.
          </p>
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={close} disabled={loading}>
              Keep subscription
            </Button>
            <Button variant="danger" loading={loading} onClick={handleCancel}>
              Cancel subscription
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
