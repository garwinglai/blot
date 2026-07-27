"use client";

import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Shown when a FREE account hits a plan-count limit (not a credit limit): 1
 * campaign launched to Meta, 1 analysis run, lifetime. Distinct from
 * OutOfCreditsModal — the user may still have credits for chat + image gen, so we
 * say so and point them at a subscription for the count-limited actions.
 * `limit` is "campaign" | "analysis".
 */
export default function FreeLimitModal({ isOpen, onClose, limit = "campaign" }) {
  const { openPanel } = useWorkspace();

  const goToBilling = () => {
    onClose();
    openPanel("settings", { tab: "billing" });
  };

  const used =
    limit === "analysis"
      ? "You've run your free analysis. Subscribe to run more."
      : "You've launched your free campaign. Subscribe to launch more.";

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Free accounts include 1 campaign and 1 analysis" showCloseButton>
      <p className="text-sm text-slate mb-2">{used}</p>
      <p className="text-sm text-slate mb-5">
        You still have credits. Keep chatting and generating images anytime.
      </p>
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onClose}>
          Maybe later
        </Button>
        <Button variant="primary" onClick={goToBilling}>
          Subscribe
        </Button>
      </div>
    </Modal>
  );
}
