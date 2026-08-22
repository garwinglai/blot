"use client";

import { useState } from "react";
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
  // Drawn in every card, owned here — flipping one flips them all, so the two
  // plans are always being compared on the same term. Opens on bi-annual: it's
  // the only term that enters the challenge, and the challenge is what this
  // screen is selling.
  const [billingInterval, setBillingInterval] = useState("semiannual"); // named to avoid shadowing the global setInterval
  const [joined, setJoined] = useState(false);
  // Leaving without the offer isn't instant: it writes the profile, warms the
  // getting-started data and then routes. Without this the button sat dead for
  // a second or two and people clicked it twice.
  const [skipping, setSkipping] = useState(false);
  // A bi-annual buyer gets told they're in before we move them along; a monthly
  // buyer goes straight through, because they haven't entered anything. The term
  // comes from the card that was clicked, since each card owns its own switch.
  const checkout = usePaywallCheckout({
    onPaid: async (interval) => {
      if (interval === "semiannual") setJoined(true);
      else await onSubscribed();
    },
  });

  const handleSkip = async () => {
    if (skipping) return;
    setSkipping(true);
    try {
      await onSkip();
    } catch {
      // Stayed on the paywall, so give the button back rather than leaving a
      // spinner spinning on a click that went nowhere.
      setSkipping(false);
    }
  };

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

      <div className="mt-7 grid gap-4 sm:grid-cols-2">
        {PAID_PLAN_IDS.map((planId) => (
          <PaywallPlanCard
            key={planId}
            planId={planId}
            interval={billingInterval}
            onIntervalChange={setBillingInterval}
            busy={checkout.busyPlan || (skipping ? "skip" : null)}
            onSubscribe={checkout.subscribe}
          />
        ))}
      </div>

      {checkout.error ? (
        <p className="mt-4 text-center text-sm text-apricot-deep">{checkout.error}</p>
      ) : null}

      {/* A real button, not an underlined link. Leaving without the offer is a
          legitimate choice and hiding it as small grey text made the screen feel
          like it had only one door.

          Apricot-TINTED rather than solid, for two reasons. Solid would out-shout
          the plum CTAs above, and this screen is selling those. And --color-apricot
          is #F4A798, a light peach: cream text on it lands around 1.9:1, which is
          unreadable. The tint + --color-apricot-deep pairing is the same one the
          urgency pill at the top of this screen already uses. */}
      <div className="mt-7 text-center">
        <button
          type="button"
          onClick={handleSkip}
          disabled={skipping || !!checkout.busyPlan}
          className="inline-flex items-center gap-2 rounded-lg border border-apricot/50 bg-apricot/15 px-6 py-3 text-sm font-medium text-apricot-deep transition-colors hover:bg-apricot/25 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-apricot/15"
        >
          {skipping ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-apricot-deep border-t-transparent" />
              Setting up your account...
            </>
          ) : (
            PAYWALL.skip
          )}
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
