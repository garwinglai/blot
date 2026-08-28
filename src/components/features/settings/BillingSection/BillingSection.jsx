"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SkeletonBar, SkeletonBlock } from "@/components/ui";
import { Toggle } from "@/components/ui/Toggle";
import EmbeddedCheckoutModal from "@/components/features/billing/EmbeddedCheckoutModal";
import CancelSubscriptionModal from "@/components/features/billing/CancelSubscriptionModal";
import ReferAFriendCard from "@/components/features/billing/ReferAFriendCard";
import PaymentHistoryModal from "@/components/features/billing/PaymentHistoryModal";
import ChallengeJoinedModal from "@/components/features/billing/ChallengeJoinedModal";
import ChangePlanSection from "./ChangePlanSection";
import { summarizeUsage, fmtUsd, fmtPct } from "@/lib/billing/usageSummary";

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
  // Whether the checkout now in flight is the one that enters the challenge.
  // Captured when it STARTS, because by the time it completes the account is a
  // subscriber and no longer reads as eligible.
  const [joiningChallenge, setJoiningChallenge] = useState(false);
  const [showChallengeJoined, setShowChallengeJoined] = useState(false);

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
    setJoiningChallenge(
      body.type === "subscription" && body.interval === "semiannual" && !!status?.challengeEligible
    );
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
    // Congratulate only a real entry: a bi-annual purchase made while the offer
    // was still open. Monthly buyers and existing subscribers see nothing.
    if (joiningChallenge) {
      setJoiningChallenge(false);
      setShowChallengeJoined(true);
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

  // ⚠️ THE HEADING WAITED ON STRIPE. "Loading..." replaced this whole section
  // including its own title, so the Billing tab briefly had no billing on it.
  // The heading and the "Invoices" way out are constants; only the numbers are
  // in flight, so only the numbers stand in.
  if (loading) {
    return (
      <div className="max-w-2xl space-y-10" role="status" aria-label="Loading billing">
        <div>
          <h2 className="text-lg font-medium text-ink">Billing</h2>
          <p className="text-sm text-slate mt-0.5">Credits power every generation.</p>
        </div>
        <div className="space-y-5">
          <SkeletonBar className="h-3 w-24" />
          <SkeletonBar className="h-2 w-full" />
          <SkeletonBar className="h-3 w-32" />
          <SkeletonBar className="h-2 w-full" />
        </div>
        <SkeletonBlock className="h-28 w-full" />
      </div>
    );
  }
  if (!status) return <div className="py-8 text-slate">Couldn&apos;t load billing.</div>;

  // Bars, plan label, and balances — shared with the dock usage meter so the two
  // surfaces always report the same numbers.
  const {
    isPaid,
    isFreePlan,
    isCanceling,
    planLabel,
    planLeft,
    usagePct,
    purchasedTotal,
    purchasedLeft,
    purchasedPct,
    purchasedDollars,
  } = summarizeUsage(status);

  const busy = loadingAction !== null;
  const validAmount = Number(customAmount) >= status.topup.minUsd;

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
        {/* Plan — only shown for a paid plan (there's no free plan card) */}
        {isPaid ? (
        <div className="flex items-center gap-8">
          <div className="w-40 shrink-0">
            <div className="text-xs text-slate">Current plan</div>
            <div className="text-sm font-semibold text-ink mt-0.5">
              {planLabel}
              <span className="text-sm font-normal text-slate ml-1.5">
                · {planLeft.toLocaleString()} credits
              </span>
            </div>
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs text-slate mb-1.5">
              <span>{Math.round(usagePct)}% used</span>
              {/* Two different dates on a semi-annual plan: credits reset monthly
                  (periodEnd), the subscription ends at the term (renewsOn). */}
              <span>
                {isCanceling && (status.renewsOn || status.periodEnd)
                  ? `Cancels ${new Date(status.renewsOn || status.periodEnd).toLocaleDateString()}`
                  : isPaid && status.periodEnd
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
              {/* Nothing in this pool was purchased on the free plan: it is the
                  signup grant. Same label the dock meter uses. */}
              <div className="text-xs text-slate">
                {isFreePlan ? "Free credits" : "Purchased credits"}
              </div>
              <div className="text-sm font-semibold text-ink mt-0.5">
                {fmtUsd(purchasedDollars)}
                <span className="text-sm font-normal text-slate ml-1.5">
                  {purchasedLeft.toLocaleString()} credits
                </span>
              </div>
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between text-xs text-slate mb-1.5">
                <span>{fmtPct(purchasedPct)}% used{isPaid ? " this month" : ""}</span>
                <span>Never expires</span>
              </div>
              <div className="h-2 rounded-full bg-coal/30 overflow-hidden">
                <div
                  className="h-full rounded-full bg-plum transition-all duration-500"
                  style={{ width: `${purchasedPct}%` }}
                />
              </div>
              {/* The hold-back only applies to active subscribers (free/lapsed
                  users always spend purchased credits), so this is paid-only. */}
              {isPaid ? (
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

      {/* Plans — choose (free), or upgrade / downgrade (subscriber) */}
      <ChangePlanSection
        status={status}
        busy={busy || finalizing}
        onRefresh={() => load()}
        onStartCheckout={(plan, interval) =>
          startCheckout({ type: "subscription", plan, interval }, "subscription")
        }
      />

      {/* Manage subscription — cancel / refund for active subscribers. Refund stays
          reachable while the plan is still active even after canceling. */}
      {isPaid ? (
        <div className="flex items-center gap-4 text-sm">
          {isCanceling ? (
            <span className="text-slate">
              {status.renewsOn || status.periodEnd
                ? `Cancels on ${new Date(status.renewsOn || status.periodEnd).toLocaleDateString()}`
                : "Cancels at period end"}
            </span>
          ) : (
            <button
              onClick={() => { setCancelMode("cancel"); setShowCancel(true); }}
              disabled={busy}
              className="text-plum hover:underline disabled:opacity-50"
            >
              Manage subscription
            </button>
          )}
          <button
            onClick={() => { setCancelMode("refund"); setShowCancel(true); }}
            disabled={busy}
            className="text-plum hover:underline disabled:opacity-50"
          >
            Request a refund
          </button>
        </div>
      ) : null}

      {/* Add credits — subscribers only, but LOCKED rather than hidden. A
          non-subscriber sees the real amounts and the real rate, dimmed and
          inert, so they know what a plan unlocks instead of wondering whether the
          feature exists. The checkout endpoint enforces the same rule, so this is
          presentation; `locked` never has to be trusted. */}
      {(() => {
        const locked = !status.canBuyCredits;
        return (
      <div className="rounded-2xl border border-silver/30 p-5">
        <div className="font-medium text-ink">Add credits</div>
        <div className="text-sm text-slate mt-0.5 mb-4">
          {locked
            ? "Subscribe to unlock adding credits. Any amount, anytime, and they never expire."
            : "Top up any amount. Purchased credits never expire."}
        </div>

        {/* Dimmed, with every control individually `disabled`. Deliberately NOT
            `inert`/`aria-hidden`: the content stays in the accessibility tree, so
            a screen reader user hears the amounts and the rate too and learns
            what subscribing unlocks — which is the whole reason it's shown. */}
        <div className={locked ? "opacity-50" : undefined}>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl border border-silver/40 px-3 py-2.5 flex-1 min-w-0 focus-within:border-plum/50 transition-colors">
              <span className="text-sm text-slate mr-1">$</span>
              <input
                type="number"
                min={status.topup.minUsd}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder={`${status.topup.minUsd} or more`}
                disabled={locked}
                className="w-full bg-transparent text-sm text-ink outline-none"
              />
            </div>
            <Button
              variant="outline-plum"
              loading={loadingAction === "topup"}
              disabled={locked || busy || !validAmount}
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
                disabled={locked}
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
            {/* Not toFixed(2): the rate is sub-cent ($0.005), which would print
                "$0.01" and contradict the credits the user actually receives. */}
            ${status.topup.perCreditUsd.toFixed(3).replace(/0$/, "")} per credit. ${status.topup.minUsd} minimum.
            Purchased credits are non-refundable.
          </div>
        </div>
      </div>
        );
      })()}

      {/* Refer a friend — own row, half width */}
      <div className="w-1/2 rounded-2xl border border-silver/30 p-5 mb-10">
        <ReferAFriendCard
          bare
          link={status.referralLink}
          rewardCredits={status.referralReward}
          friendCredits={status.referralFriendReward}
        />
      </div>

      <ChallengeJoinedModal
        isOpen={showChallengeJoined}
        onClose={() => setShowChallengeJoined(false)}
      />

      <EmbeddedCheckoutModal
        clientSecret={clientSecret}
        onClose={() => setClientSecret(null)}
        onComplete={onCheckoutComplete}
      />

      {/* periodEnd here means "when access ends" — that's the RENEWAL date, not the
          credit reset. On semi-annual those are up to 6 months apart. */}
      <CancelSubscriptionModal
        isOpen={showCancel}
        onClose={() => setShowCancel(false)}
        onConfirm={cancelSubscription}
        onChanged={() => load()}
        periodEnd={status.renewsOn || status.periodEnd}
        plan={status.plan}
        monthlyGrant={status.monthlyGrant}
        initialMode={cancelMode}
        refundRequested={status.refundRequested}
      />

      <PaymentHistoryModal isOpen={showInvoices} onClose={() => setShowInvoices(false)} />
    </div>
  );
}
