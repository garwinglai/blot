"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import TrialBanner from "./TrialBanner";

const fmtUsd = (n) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/**
 * Shown when a turn is blocked because the user can't spend. Two shapes:
 *  - Purchased credits held back (heldBack + a balance): the fix is one switch,
 *    not a purchase — so the primary CTA turns added-credits usage on right here.
 *  - Otherwise (free, or paid with nothing purchased left): send them to billing
 *    to subscribe or add credits.
 * "View billing" always routes to the billing tab where checkout lives.
 */
export default function OutOfCreditsModal({
  isOpen,
  onClose,
  plan = "free",
  heldBack = false,
  purchasedDollars = 0,
}) {
  const { openPanel } = useWorkspace();
  const [enabling, setEnabling] = useState(false);
  const isFree = plan === "free";
  // Purchased credits exist but are switched off — one toggle unblocks them.
  const hasHeldCredits = heldBack && purchasedDollars > 0;

  const goToBilling = () => {
    onClose();
    openPanel("settings", { tab: "billing" });
  };

  // Turn added-credits usage on so the held-back purchased credits become
  // spendable, then close so the user can resend.
  const enableAddedCredits = async () => {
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

  const title = hasHeldCredits ? "Your plan credits ran out" : "You're out of credits";

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} showCloseButton>
      <p className="text-sm text-slate mb-5">
        {hasHeldCredits
          ? `You have ${fmtUsd(purchasedDollars)} in purchased credits, but they're switched off so we left them untouched. Turn them on to keep going with the credits you already paid for.`
          : isFree
            // A free account has no monthly reset (monthlyGrant is 0), so never
            // promise a refill here.
            ? "You've used everything included with your trial. Pick a plan to keep going."
            : "You've used this period's credits. Add credits to keep going, or wait for your next reset."}
      </p>
      {/* A trial user can run out of credits with days still left, so show the
          deadline too. Renders nothing for subscribers or outside a trial. */}
      <div className="mb-5">
        <TrialBanner compact />
      </div>

      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={goToBilling}>
          View billing
        </Button>
        {hasHeldCredits ? (
          <Button variant="primary" loading={enabling} onClick={enableAddedCredits}>
            Enable added credits usage
          </Button>
        ) : (
          <Button variant="primary" onClick={goToBilling}>
            {isFree ? "Subscribe" : "Add credits"}
          </Button>
        )}
      </div>
    </Modal>
  );
}
