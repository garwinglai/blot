"use client";

import { useState } from "react";

/**
 * ⚠️ MOVED HERE FROM onboarding/PaywallStep/ SO TWO SURFACES CAN SHARE IT. The
 * end-of-onboarding paywall and the trial-over modal run the identical flow —
 * open embedded checkout, confirm the session the moment it is paid — and the
 * alternative was chat reaching into the onboarding feature folder for a hook.
 * `onPaid` is the only thing that differs between them, which is why it is the
 * only thing either caller passes.
 *
 * Subscribe from the paywall: open Stripe's embedded checkout for a plan, then
 * confirm the session the moment it's paid so credits land without waiting on
 * the webhook (the webhook also grants, deduped — exactly once).
 *
 * `onPaid` runs after confirmation and owns what happens next, which for the
 * paywall is finishing onboarding and moving the user to home. It receives the
 * interval that was actually bought: each card carries its own switch now, so
 * the term is a property of the click, not of the screen.
 */
export default function usePaywallCheckout({ onPaid }) {
  const [busyPlan, setBusyPlan] = useState(null);
  const [clientSecret, setClientSecret] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [boughtInterval, setBoughtInterval] = useState(null);
  const [error, setError] = useState(null);
  const [finalizing, setFinalizing] = useState(false);

  const subscribe = async (plan, interval) => {
    setBusyPlan(plan);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "subscription", plan, interval }),
      });
      const data = await res.json().catch(() => ({}));
      if (!data.clientSecret) {
        setError(data.message || data.error || "Couldn't start checkout.");
        return;
      }
      setClientSecret(data.clientSecret);
      setSessionId(data.sessionId);
      setBoughtInterval(interval);
    } catch {
      setError("Couldn't start checkout.");
    } finally {
      setBusyPlan(null);
    }
  };

  const close = () => {
    setClientSecret(null);
    setSessionId(null);
    setBoughtInterval(null);
  };

  const complete = async () => {
    // Read both before close() clears them — what happens next depends on the
    // term that was bought, and close() is what tears that state down.
    const paidSessionId = sessionId;
    const paidInterval = boughtInterval;
    close();
    setFinalizing(true);
    try {
      if (paidSessionId) {
        try {
          await fetch("/api/billing/confirm", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: paidSessionId }),
          });
        } catch {
          // The webhook still grants — don't strand the user on a failed confirm.
        }
      }
      await onPaid(paidInterval);
    } finally {
      setFinalizing(false);
    }
  };

  return { busyPlan, clientSecret, error, finalizing, subscribe, close, complete };
}
