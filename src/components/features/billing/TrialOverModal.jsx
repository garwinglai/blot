"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { PAID_PLAN_IDS } from "@/lib/billing/creditConfig";
import IntervalToggle from "@/components/ui/IntervalToggle";
import TrialPlanCard from "./TrialPlanCard";
import EmbeddedCheckoutModal from "./EmbeddedCheckoutModal";
import usePaywallCheckout from "./usePaywallCheckout";

/**
 * Shown when a spend action is refused because the 7 days are up.
 *
 * ⚠️ It must stay closable. The gate is on spend actions, not the app: an expired
 * trial can still read campaigns, open reports, and pause ads live on Meta.
 *
 * It does not mention credits. The user usually still has a balance, the date ran
 * out first. OutOfCreditsModal covers balances and is raised by a different signal.
 *
 * Checkout runs through usePaywallCheckout, so the card form opens inline and
 * credits land on confirm rather than waiting for the webhook.
 */
export default function TrialOverModal({ isOpen, onClose }) {
  // Opens on semiannual, the cheaper-per-month term. Monthly is one click away.
  const [interval, setInterval] = useState("semiannual");
  const checkout = usePaywallCheckout({
    onPaid: async () => {
      // The webhook and /api/billing/confirm have both granted by now. A full
      // reload is the honest way to pick up the new plan everywhere at once —
      // the balance meter, the gate, and any panel holding stale billing state.
      onClose();
      if (typeof window !== "undefined") window.location.reload();
    },
  });

  return (
    <>
      <Modal
        isOpen={isOpen && !checkout.clientSecret}
        onClose={onClose}
        title="Your free trial has ended"
        maxWidth="max-w-2xl"
        showCloseButton
      >
        <p className="text-sm text-slate mb-5">
          Pick a plan to keep building campaigns. Your work is saved, and anything
          already running on Meta keeps running.
        </p>

        {/* One interval control over both cards, as on the landing pricing
            section. A switch per card would suggest the plans sell on different
            terms. */}
        <IntervalToggle value={interval} onChange={setInterval} />

        <div className="mt-6 grid items-stretch gap-4 sm:grid-cols-2">
          {PAID_PLAN_IDS.map((planId) => (
            <TrialPlanCard
              key={planId}
              planId={planId}
              interval={interval}
              busy={checkout.busyPlan}
              onSubscribe={checkout.subscribe}
            />
          ))}
        </div>

        {checkout.error ? (
          <p className="mt-4 text-sm text-apricot-deep">{checkout.error}</p>
        ) : null}

        <p className="mt-5 text-xs text-slate">
          Cancel anytime. If you change your mind within 7 days of the charge and
          have barely used the month, we refund it.
        </p>
      </Modal>

      <EmbeddedCheckoutModal
        clientSecret={checkout.clientSecret}
        onClose={checkout.close}
        onComplete={checkout.complete}
      />
    </>
  );
}
