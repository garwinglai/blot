"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Billing settings — credit balance, subscribe / manage, and top-ups. Chat is
 * free; credits power generation. All checkout flows redirect to Stripe.
 */
export default function BillingSection() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/billing/status");
      if (res.ok) setStatus(await res.json());
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const startCheckout = async (body) => {
    setBusy(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else alert(data.error || "Couldn't start checkout.");
    } finally {
      setBusy(false);
    }
  };

  const manageSubscription = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else alert(data.error || "Couldn't open the billing portal.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="py-8 text-slate">Loading...</div>;
  if (!status) return <div className="py-8 text-slate">Couldn't load billing.</div>;

  const isPro = status.plan === "pro" && status.subscriptionStatus === "active";

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-lg font-medium text-ink mb-1">Billing</h2>
        <p className="text-sm text-slate">Credits power every generation. Chat is included.</p>
      </div>

      <div className="rounded-2xl border border-silver/30 p-6">
        <div className="text-sm text-slate">Credits remaining</div>
        <div className="text-4xl font-semibold text-ink mt-1">{status.balance.toLocaleString()}</div>
        {status.subscriptionBalance > 0 ? (
          <div className="text-sm text-slate mt-2">
            {status.subscriptionBalance.toLocaleString()} from your plan (reset each month),{" "}
            {status.rolloverBalance.toLocaleString()} that roll over
          </div>
        ) : null}
        <div className="text-sm text-slate mt-2">
          {isPro ? "Pro plan" : "Free plan"}
          {status.earlyBird ? " · early-member bonus active" : ""}
          {isPro && status.periodEnd ? ` · renews ${new Date(status.periodEnd).toLocaleDateString()}` : ""}
        </div>
      </div>

      {!isPro ? (
        <div className="rounded-2xl border border-silver/30 p-6">
          <div className="font-medium text-ink">Pro</div>
          <div className="text-sm text-slate mt-1 mb-4">
            ${status.pro.priceUsd} a month for {status.pro.credits.toLocaleString()} credits.
            {status.earlyBird ? " As an early member you get 50% extra every month." : ""}
          </div>
          <Button variant="primary" onClick={() => startCheckout({ type: "subscription" })} disabled={busy}>
            Subscribe
          </Button>
        </div>
      ) : (
        <div className="rounded-2xl border border-silver/30 p-6">
          <div className="font-medium text-ink">Pro plan active</div>
          <div className="text-sm text-slate mt-1 mb-4">
            Update your card, change, or cancel your plan.
          </div>
          <Button variant="outline" onClick={manageSubscription} disabled={busy}>
            Manage subscription
          </Button>
        </div>
      )}

      <div className="rounded-2xl border border-silver/30 p-6">
        <div className="font-medium text-ink mb-1">Add credits</div>
        <div className="text-sm text-slate mb-4">Need more before your next reset? Top up anytime.</div>
        <div className="flex gap-2 flex-wrap">
          {status.topups.map((t) => (
            <Button
              key={t.id}
              variant="outline"
              onClick={() => startCheckout({ type: "topup", packId: t.id })}
              disabled={busy}
            >
              {t.credits.toLocaleString()} credits for ${t.priceUsd}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
