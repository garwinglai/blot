"use client";

import { useState } from "react";

/**
 * Subscribe from the paywall: open Stripe's embedded checkout for a plan, then
 * confirm the session the moment it's paid so credits land without waiting on
 * the webhook (the webhook also grants, deduped — exactly once).
 *
 * `onPaid` runs after confirmation and owns what happens next, which for the
 * paywall is finishing onboarding and moving the user to home.
 */
export default function usePaywallCheckout({ interval, onPaid }) {
  const [busyPlan, setBusyPlan] = useState(null);
  const [clientSecret, setClientSecret] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [error, setError] = useState(null);
  const [finalizing, setFinalizing] = useState(false);

  const subscribe = async (plan) => {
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
    } catch {
      setError("Couldn't start checkout.");
    } finally {
      setBusyPlan(null);
    }
  };

  const close = () => {
    setClientSecret(null);
    setSessionId(null);
  };

  const complete = async () => {
    const paidSessionId = sessionId;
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
      await onPaid();
    } finally {
      setFinalizing(false);
    }
  };

  return { busyPlan, clientSecret, error, finalizing, subscribe, close, complete };
}
