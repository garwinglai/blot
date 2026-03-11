"use client";

import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui";
import { Button } from "@/components/ui";
import { getPaidPlans } from "@/data/plans";

/**
 * Popup modal shown when the user hits their daily token cap.
 * Suggests upgrading to Starter or Pro.
 */
export default function UsageCapModal({ isOpen, onClose, used, cap }) {
  const router = useRouter();
  const paidPlans = getPaidPlans();

  const handleUpgrade = () => {
    onClose();
    router.push("/settings?tab=billing");
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Daily limit reached" glow>
      <p className="text-sm text-slate mb-4">
        You&apos;ve used{" "}
        <span className="text-ink font-medium">{(used || 0).toLocaleString()}</span> of your{" "}
        <span className="text-ink font-medium">{(cap || 0).toLocaleString()}</span> daily tokens.
      </p>

      <p className="text-sm text-slate mb-5">
        Upgrade your plan for a higher daily cap.
      </p>

      <div className="space-y-2 mb-5">
        {paidPlans.map((plan) => (
          <div
            key={plan.id}
            className="flex items-center justify-between rounded-lg border border-silver/40 px-4 py-3"
          >
            <div>
              <p className="text-sm font-medium text-ink">{plan.name}</p>
              <p className="text-xs text-slate">
                {plan.dailyTokenCap.toLocaleString()} tokens/day
              </p>
            </div>
            <span className="text-sm font-medium text-ink">${plan.price}/mo</span>
          </div>
        ))}
      </div>

      <div className="flex gap-3">
        <Button variant="primary" onClick={handleUpgrade} className="flex-1">
          Upgrade plan
        </Button>
        <Button variant="ghost" onClick={onClose} className="flex-1">
          Continue tomorrow
        </Button>
      </div>
    </Modal>
  );
}
