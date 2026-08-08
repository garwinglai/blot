"use client";

import { useState } from "react";
import BillingIntervalToggle from "@/components/ui/BillingIntervalToggle";
import EmbeddedCheckoutModal from "@/components/features/billing/EmbeddedCheckoutModal";
import ChallengeJoinedModal from "@/components/features/billing/ChallengeJoinedModal";
import { PAID_PLAN_IDS } from "@/lib/billing/creditConfig";
import { PAYWALL } from "@/content/paywall";
import PaywallPlanCard from "./PaywallPlanCard";
import usePaywallCheckout from "./usePaywallCheckout";

/**
 * Last screen of onboarding, reached whether the user filled everything in or
 * skipped all of it. Two plans, or leave without the offer.
 *
 * The rules aren't restated here — the floating challenge widget is on screen
 * beside this and holds them, which is why it stays mounted through onboarding.
 */
export default function PaywallStep({ onSkip, onSubscribed }) {
  // Opens on bi-annual: it's the only term that enters the challenge, and the
  // challenge is what this screen is selling.
  const [billingInterval, setBillingInterval] = useState("semiannual"); // named to avoid shadowing the global setInterval
  const challengeTerm = billingInterval === "semiannual";
  const [joined, setJoined] = useState(false);
  // A bi-annual buyer gets told they're in before we move them along; a monthly
  // buyer goes straight through, because they haven't entered anything.
  const checkout = usePaywallCheckout({
    interval: billingInterval,
    onPaid: challengeTerm ? async () => setJoined(true) : onSubscribed,
  });

  if (checkout.finalizing) {
    return (
      <div className="py-16 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-plum border-t-transparent" />
        <p className="mt-4 text-sm text-slate">Activating your plan...</p>
      </div>
    );
  }

  return (
    // Bottom padding clears the floating challenge bar, so the last thing on the
    // page is never sitting underneath it.
    <div className="pb-20">
      <div className="text-center">
        <span className="inline-flex rounded-full bg-apricot/15 px-3 py-1 text-xs font-semibold text-apricot-deep">
          {PAYWALL.urgency}
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-[-0.01em] text-ink">
          {PAYWALL.heading}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate">
          {PAYWALL.sub}
        </p>
      </div>

      {/* No savings label beside the toggle here. Each card already carries its
          own rate and dollar saving on the bi-annual view, so it was the same
          claim twice, in a weaker form. */}
      <div className="mt-7 flex flex-col items-center gap-2">
        <BillingIntervalToggle value={billingInterval} onChange={setBillingInterval} />
        {/* Says what moving off bi-annual costs them, at the moment they do it. */}
        <p
          aria-hidden={challengeTerm}
          className={`min-h-5 text-sm text-slate transition-opacity duration-300 ${
            challengeTerm ? "opacity-0" : "opacity-100"
          }`}
        >
          {PAYWALL.monthlyNote}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {PAID_PLAN_IDS.map((planId) => (
          <PaywallPlanCard
            key={planId}
            planId={planId}
            interval={billingInterval}
            busy={checkout.busyPlan}
            onSubscribe={checkout.subscribe}
            challengeTerm={challengeTerm}
          />
        ))}
      </div>

      {checkout.error ? (
        <p className="mt-4 text-center text-sm text-apricot-deep">{checkout.error}</p>
      ) : null}

      <div className="mt-7 text-center">
        <button
          type="button"
          onClick={onSkip}
          className="text-sm text-slate underline underline-offset-4 transition-colors hover:text-ink"
        >
          {PAYWALL.skip}
        </button>
      </div>

      <EmbeddedCheckoutModal
        clientSecret={checkout.clientSecret}
        onClose={checkout.close}
        onComplete={checkout.complete}
      />

      {/* Dismissing it finishes onboarding — the congratulation is the last
          thing between paying and landing on home. */}
      <ChallengeJoinedModal isOpen={joined} onClose={onSubscribed} />
    </div>
  );
}
