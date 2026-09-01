"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { loadStripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";

// Loaded once. Requires NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY for the current Stripe
// environment (sandbox or live).
const stripePromise = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  ? loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)
  : null;

/**
 * Inline Stripe checkout. Renders the payment form on our page (no redirect).
 * The modal is capped to the viewport with internal scroll so a tall form never
 * runs off-screen. `onComplete` fires once payment succeeds; the webhook grants
 * the credits, so the caller should refresh the balance after.
 */
export default function EmbeddedCheckoutModal({ clientSecret, onClose, onComplete }) {
  const open = !!clientSecret;

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-coal/30 backdrop-blur-sm" onClick={onClose} />

      {/* bg-raised, not bg-paper: this is a floating surface and every other one
          (including the Modal primitive right beside it) uses raised. On the dark
          theme paper reads as the page ground, so the checkout box lost its edge
          against the backdrop. */}
      <div className="relative bg-raised rounded-2xl shadow-xl border border-silver/30 w-full max-w-md max-h-[88vh] flex flex-col">
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 p-1 rounded-lg hover:bg-coal/10 transition-colors"
        >
          <XMarkIcon className="w-5 h-5 text-slate" />
        </button>

        <div className="overflow-y-auto rounded-2xl p-4 pt-11">
          {!stripePromise ? (
            <div className="py-8 text-center text-sm text-slate">
              Payments aren&apos;t configured yet.
            </div>
          ) : (
            <EmbeddedCheckoutProvider stripe={stripePromise} options={{ clientSecret, onComplete }}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
