"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import EmbeddedCheckoutModal from "@/components/features/billing/EmbeddedCheckoutModal";
import CancelSubscriptionModal from "@/components/features/billing/CancelSubscriptionModal";
import ReferAFriendCard from "@/components/features/billing/ReferAFriendCard";
import PaymentHistoryModal from "@/components/features/billing/PaymentHistoryModal";

const creditsFor = (amt, perCredit) => Math.round((Number(amt) || 0) / perCredit);
const fmtUsd = (n) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
// Whole numbers normally, but 2 decimals for a sub-1% sliver so a large purchased
// balance still shows real progress (e.g. "0.22%") instead of rounding to "0%".
const fmtPct = (p) => (p > 0 && p < 1 ? p.toFixed(2) : String(Math.round(p)));

/**
 * Billing settings — credit balance, the Free/Pro plans side by side, and
 * flexible top-ups. Checkout renders inline (embedded Stripe), and the webhook
 * grants the credits, so the balance refreshes after a successful payment.
 */
export default function BillingSection() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true); // full-page, first mount only
  const [refreshing, setRefreshing] = useState(false); // in-place value refresh after an action
  const [loadingAction, setLoadingAction] = useState(null); // "subscription" | "topup" | null
  const [customAmount, setCustomAmount] = useState("");
  const [clientSecret, setClientSecret] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [showCancel, setShowCancel] = useState(false);
  const [showInvoices, setShowInvoices] = useState(false);
  const [autoSpend, setAutoSpend] = useState(true); // spend purchased credits after plan runs out
  const [savingPref, setSavingPref] = useState(false);
  const [finalizing, setFinalizing] = useState(false); // confirming + refreshing right after checkout
  const [checkoutType, setCheckoutType] = useState(null); // "subscription" | "topup" — which checkout is open/finalizing
  const [cancelMode, setCancelMode] = useState("cancel"); // which view the cancel/refund modal opens to

  // initial=true shows the full-page loader (nothing to show yet). Refreshes after
  // an action keep the page mounted and only flag the credit rows as updating, so
  // the page never blinks.
  const load = async ({ initial = false, silent = false } = {}) => {
    if (initial) setLoading(true);
    else if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/billing/status");
      if (res.ok) setStatus(await res.json());
    } finally {
      if (initial) setLoading(false);
      else if (!silent) setRefreshing(false);
    }
  };
  useEffect(() => {
    load({ initial: true });
  }, []);

  // Keep the toggle in sync with the server's saved preference (default on).
  useEffect(() => {
    if (status) setAutoSpend(status.autoSpendPurchased !== false);
  }, [status]);

  // Flip the auto-spend preference. Optimistic — revert if the save fails.
  const toggleAutoSpend = async () => {
    const next = !autoSpend;
    setAutoSpend(next);
    setSavingPref(true);
    try {
      const res = await fetch("/api/billing/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSpendPurchased: next }),
      });
      if (!res.ok) setAutoSpend(!next);
    } catch {
      setAutoSpend(!next);
    } finally {
      setSavingPref(false);
    }
  };

  const startCheckout = async (body, action) => {
    setLoadingAction(action);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.clientSecret) {
        setClientSecret(data.clientSecret);
        setSessionId(data.sessionId);
        setCheckoutType(action);
      } else {
        alert(data.error || "Couldn't start checkout.");
      }
    } finally {
      setLoadingAction(null);
    }
  };

  // Payment succeeded inline. Confirm the session so credits land immediately
  // (the webhook also grants, deduped — exactly once), then refresh the balance.
  const onCheckoutComplete = async () => {
    const sid = sessionId;
    setClientSecret(null);
    setSessionId(null);
    setCustomAmount("");
    // The embedded form has closed but credits aren't granted yet — show a clear
    // "activating" state while we confirm the session and refresh, instead of a
    // few seconds of frozen, stale UI.
    setFinalizing(true);
    try {
      if (sid) {
        try {
          await fetch("/api/billing/confirm", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: sid }),
          });
        } catch {
          // The webhook will still grant; just fall through to refresh.
        }
      }
      await load({ silent: true }); // the finalizing banner is the feedback, so don't also dim
    } finally {
      setFinalizing(false);
    }
    // Safety net for a late webhook grant — refresh values without dimming again.
    setTimeout(() => load({ silent: true }), 2000);
  };

  // Cancel on-platform. Throws on failure so the modal keeps open and shows why.
  const cancelSubscription = async () => {
    const res = await fetch("/api/billing/cancel", { method: "POST" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Couldn't cancel subscription.");
    }
    await load();
  };

  if (loading) return <div className="py-8 text-slate">Loading...</div>;
  if (!status) return <div className="py-8 text-slate">Couldn't load billing.</div>;

  // "canceling" still has Pro access and credits until the period ends.
  const isPro =
    status.plan === "pro" &&
    (status.subscriptionStatus === "active" || status.subscriptionStatus === "canceling");
  const isCanceling = status.subscriptionStatus === "canceling";
  const busy = loadingAction !== null;
  const usageMultiplier = Math.max(2, Math.round((status.pro.credits || 0) / (status.freeGrant || 1)));
  const validAmount = Number(customAmount) >= status.topup.minUsd;

  // Plan usage bar — how much of this period's allotment (plan credits for Pro,
  // the free grant otherwise) has been USED. Gray track, purple fill that grows
  // with usage; empty when nothing is used yet.
  const allotment = isPro ? status.monthlyGrant || status.pro.credits : status.freeGrant;
  const planLeft = status.planBalance;
  const usedCredits = Math.max(0, allotment - planLeft);
  const usagePct = allotment > 0 ? Math.max(0, Math.min(100, (usedCredits / allotment) * 100)) : 0;

  // Purchased credits — a separate pool, spent only after plan credits run out.
  // The bar is scoped to this billing period (purchasedTotal = spent this period +
  // remaining), so it reads like the plan bar and stays bounded for a pool that
  // never expires. Resets each renewal.
  const purchasedTotal = status.purchasedTotal || 0;
  const purchasedLeft = status.purchasedBalance || 0;
  const purchasedUsed = Math.max(0, purchasedTotal - purchasedLeft);
  const purchasedPct = purchasedTotal > 0 ? Math.max(0, Math.min(100, (purchasedUsed / purchasedTotal) * 100)) : 0;
  const purchasedDollars = purchasedLeft * status.topup.perCreditUsd;
  const proPerCredit = status.pro.credits > 0 ? status.pro.priceUsd / status.pro.credits : 0;

  return (
    <div className="max-w-2xl space-y-10">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-medium text-ink">Billing</h2>
          <p className="text-sm text-slate mt-0.5">Credits power every generation.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowInvoices(true)}
          className="text-sm text-plum hover:underline"
        >
          Invoices
        </button>
      </div>

      {finalizing ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-plum/5 px-4 py-3 text-sm text-ink">
          <span className="w-4 h-4 border-2 border-plum/30 border-t-plum rounded-full animate-spin shrink-0" />
          {checkoutType === "topup" ? "Adding your credits..." : "Activating your plan..."}
        </div>
      ) : null}

      {/* Usage — plan and purchased, equal weight */}
      <div
        className={`space-y-5 transition-opacity duration-300 ${refreshing ? "opacity-40" : "opacity-100"}`}
        aria-busy={refreshing}
      >
        {/* Plan — only shown for Pro (there's no free plan) */}
        {isPro ? (
        <div className="flex items-center gap-8">
          <div className="w-40 shrink-0">
            <div className="text-xs text-slate">Current plan</div>
            <div className="text-sm font-semibold text-ink mt-0.5">
              Pro
              <span className="text-sm font-normal text-slate ml-1.5">
                · {planLeft.toLocaleString()} credits
              </span>
            </div>
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs text-slate mb-1.5">
              <span>{Math.round(usagePct)}% used</span>
              <span>
                {isCanceling && status.periodEnd
                  ? `Cancels ${new Date(status.periodEnd).toLocaleDateString()}`
                  : isPro && status.periodEnd
                    ? `Resets ${new Date(status.periodEnd).toLocaleDateString()}`
                    : "Doesn't reset"}
              </span>
            </div>
            <div className="h-2 rounded-full bg-coal/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-plum transition-all duration-500"
                style={{ width: `${usagePct}%` }}
              />
            </div>
          </div>
        </div>
        ) : null}

        {/* Purchased */}
        {purchasedTotal > 0 ? (
          <div className="flex items-center gap-8">
            <div className="w-40 shrink-0">
              <div className="text-xs text-slate">Purchased credits</div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {fmtUsd(purchasedDollars)}
                <span className="text-sm font-normal text-slate ml-1.5">
                  {purchasedLeft.toLocaleString()} credits
                </span>
              </div>
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between text-xs text-slate mb-1.5">
                <span>{fmtPct(purchasedPct)}% used{isPro ? " this month" : ""}</span>
                <span>Never expires</span>
              </div>
              <div className="h-2 rounded-full bg-coal/30 overflow-hidden">
                <div
                  className="h-full rounded-full bg-plum transition-all duration-500"
                  style={{ width: `${purchasedPct}%` }}
                />
              </div>
              {/* The hold-back only applies to active subscribers (free/lapsed
                  users always spend purchased credits), so this is Pro-only. */}
              {isPro ? (
                <div className="flex items-center justify-between gap-2 mt-2.5">
                  <span className="text-xs text-slate">
                    Enable credits usage after plan runs out
                  </span>
                  <Toggle
                    checked={autoSpend}
                    onChange={toggleAutoSpend}
                    disabled={savingPref}
                    label="Use purchased credits once your plan credits run out"
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Pro — full-width hero, the single primary action */}
      <div className="rounded-2xl border border-silver/30 p-5 flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-ink">Pro</span>
            {isPro ? <span className="text-xs font-medium text-plum">Current</span> : null}
          </div>
          <div className="text-sm text-slate mt-1">
            ${status.pro.priceUsd}/month <span className="text-ink">· {usageMultiplier}× the usage</span>
          </div>
          <div className="text-xs text-slate mt-0.5">
            {status.pro.credits.toLocaleString()} credits a month · ${proPerCredit.toFixed(2)} per credit
          </div>
          {!isPro ? (
            <div className="text-xs text-plum mt-1">
              Limited time: {status.proSignupBonus.toLocaleString()} bonus credits on upgrade
            </div>
          ) : null}
        </div>
        <div className="shrink-0 flex flex-col items-end gap-2">
          {isCanceling ? (
            <div className="text-sm text-slate">
              {status.periodEnd
                ? `Cancels on ${new Date(status.periodEnd).toLocaleDateString()}`
                : "Cancels at period end"}
            </div>
          ) : isPro ? (
            <button
              onClick={() => { setCancelMode("cancel"); setShowCancel(true); }}
              disabled={busy}
              className="text-sm text-plum hover:underline disabled:opacity-50"
            >
              Manage subscription
            </button>
          ) : (
            <Button
              variant="primary"
              loading={loadingAction === "subscription" || (finalizing && checkoutType === "subscription")}
              disabled={busy || finalizing}
              onClick={() => startCheckout({ type: "subscription" }, "subscription")}
            >
              Upgrade
            </Button>
          )}
          {/* Refund stays reachable even after canceling (while Pro is still active),
              so a user who cancels first can still ask for a refund. Hidden once the
              plan is no longer active. */}
          {isPro ? (
            <button
              onClick={() => { setCancelMode("refund"); setShowCancel(true); }}
              disabled={busy}
              className="text-sm text-plum hover:underline disabled:opacity-50"
            >
              Request a refund
            </button>
          ) : null}
        </div>
      </div>

      {/* Add credits — full row */}
      <div className="rounded-2xl border border-silver/30 p-5">
        <div className="font-medium text-ink">Add credits</div>
        <div className="text-sm text-slate mt-0.5 mb-4">
          Top up any amount. Purchased credits never expire.
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-silver/40 px-3 py-2.5 flex-1 min-w-0 focus-within:border-plum/50 transition-colors">
            <span className="text-sm text-slate mr-1">$</span>
            <input
              type="number"
              min={status.topup.minUsd}
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              placeholder={`${status.topup.minUsd} or more`}
              className="w-full bg-transparent text-sm text-ink outline-none"
            />
          </div>
          <Button
            variant="outline-plum"
            loading={loadingAction === "topup"}
            disabled={busy || !validAmount}
            onClick={() => startCheckout({ type: "topup", amountUsd: Number(customAmount) }, "topup")}
          >
            Buy
          </Button>
        </div>

        <div className="flex gap-2 mt-3">
          {status.topup.presets.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => setCustomAmount(String(amt))}
              className={`px-3 py-1.5 rounded-lg border text-sm transition-colors ${
                Number(customAmount) === amt
                  ? "border-plum/50 text-ink"
                  : "border-silver/40 text-slate hover:text-ink hover:border-silver"
              }`}
            >
              ${amt}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate mt-3">
          ${status.topup.perCreditUsd.toFixed(2)} per credit. ${status.topup.minUsd} minimum.
          Purchased credits are non-refundable.
        </div>
      </div>

      {/* Refer a friend — own row, half width */}
      <div className="w-1/2 rounded-2xl border border-silver/30 p-5 mb-10">
        <ReferAFriendCard bare link={status.referralLink} rewardCredits={status.referralReward} />
      </div>

      <EmbeddedCheckoutModal
        clientSecret={clientSecret}
        onClose={() => setClientSecret(null)}
        onComplete={onCheckoutComplete}
      />

      <CancelSubscriptionModal
        isOpen={showCancel}
        onClose={() => setShowCancel(false)}
        onConfirm={cancelSubscription}
        onChanged={() => load()}
        periodEnd={status.periodEnd}
        initialMode={cancelMode}
        refundRequested={status.refundRequested}
      />

      <PaymentHistoryModal isOpen={showInvoices} onClose={() => setShowInvoices(false)} />
    </div>
  );
}
