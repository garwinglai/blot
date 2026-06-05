"use client";

import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Shown when a turn is blocked because the user is out of credits. Plan-aware
 * CTA: free users subscribe, paid users top up. Both routes to the billing tab
 * where the actual checkout lives; "Maybe later" just waits for the next period.
 */
export default function OutOfCreditsModal({ isOpen, onClose, plan = "free" }) {
  const router = useRouter();
  const isFree = plan === "free";

  const goToBilling = () => {
    onClose();
    router.push("/settings?tab=billing");
  };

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
