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
 * ⚠️ IT CLOSES, AND THAT IS DELIBERATE. The gate is on ACTIONS, not on the app:
 * an expired trial can still read their campaigns, open past reports, and pause
 * anything live on Meta. A modal with no way out would imply otherwise and would
 * trap someone whose ads are spending money right now.
 *
 * ⚠️ IT DOES NOT MENTION CREDITS. Someone reading this usually still has a
 * balance — the deadline ran out first — so a credit number here invites the
 * obvious reply, "I have 900 left". The reason is the date, so the date is what
 * it says. OutOfCreditsModal is the one that talks about balances, and the two
 * are raised by different signals for exactly this reason.
 *
 * Checkout is the same flow the onboarding paywall runs (usePaywallCheckout), so
 * the card form opens inline and credits land on confirm rather than waiting for
 * the webhook. Lowest friction: pick a plan, pay, keep going, no page change.
 */
export default function TrialOverModal({ isOpen, onClose }) {
  // ⚠️ OPENS ON BI-ANNUAL. The reader has just been told their trial ended, so
  // this is the one moment they are actually comparing terms — and the
  // cheaper-per-month option is the one worth meeting first. Monthly is one
  // click away and the switch says so.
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

        {/* One control over both cards, exactly as the landing pricing section
            does it. A switch drawn inside each card is one choice rendered
            twice, and it invites the reading that Light and Pro are buyable on
            different terms. */}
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
