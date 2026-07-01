"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

const fmtUsd = (n) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/**
 * Shown when a turn is blocked because the user can't spend. Three cases:
 *  - heldBack: they HAVE purchased credits but auto-spend is off, so the turn
 *    couldn't draw from them. The fix is one toggle, not a purchase — so the CTA
 *    flips auto-spend on right here.
 *  - free: subscribe.
 *  - paid: top up.
 * The plain CTAs route to the billing tab where checkout lives.
 */
export default function OutOfCreditsModal({
  isOpen,
  onClose,
  plan = "free",
  heldBack = false,
  purchasedDollars = 0,
}) {
  const router = useRouter();
  const [enabling, setEnabling] = useState(false);
  const isFree = plan === "free";

  const goToBilling = () => {
    onClose();
    router.push("/settings?tab=billing");
  };

  // Turn auto-spend on so the held-back purchased credits become spendable, then
  // close so the user can resend.
  const enableAutoSpend = async () => {
    setEnabling(true);
    try {
      const res = await fetch("/api/billing/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSpendPurchased: true }),
      });
      if (res.ok) onClose();
    } finally {
      setEnabling(false);
    }
  };

  if (heldBack) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Your plan credits ran out" showCloseButton>
        <p className="text-sm text-slate mb-5">
          You have {fmtUsd(purchasedDollars)} in purchased credits, but auto-spend is off so we
          left them untouched. Turn it on to keep going with the credits you already paid for.
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={goToBilling}>
            Billing
          </Button>
          <Button variant="primary" loading={enabling} onClick={enableAutoSpend}>
            Turn on auto-spend
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="You're out of credits" showCloseButton>
      <p className="text-sm text-slate mb-5">
        {isFree
          ? "You've used your free credits. Subscribe to keep creating, or come back next month."
          : "You've used this period's credits. Add a top-up to keep going, or wait for your next reset."}
      </p>
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onClose}>
          Maybe later
        </Button>
        <Button variant="primary" onClick={goToBilling}>
          {isFree ? "Subscribe" : "Add credits"}
        </Button>
      </div>
    </Modal>
  );
}
