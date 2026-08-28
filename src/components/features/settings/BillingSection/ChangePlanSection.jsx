"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import BillingIntervalSwitch from "@/components/ui/BillingIntervalSwitch";
import RollingNumber from "@/components/ui/RollingNumber";
import { describePrice } from "@/lib/billing/priceDisplay";
import { CHALLENGE } from "@/content/landing-v2";
import { ChallengeModal, ChallengeCountdown } from "@/components/features/landing-v2/Challenge";

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : "period end");
const fmt = (n) => (n || 0).toLocaleString();

/**
 * Plan chooser for the billing tab. Free/lapsed users buy via Checkout
 * (onStartCheckout); active subscribers upgrade (immediate, prorated + full credit
 * delta) or downgrade (scheduled at period end) through /api/billing/change-plan.
 * A scheduled downgrade shows a "switches on <date>" note with a Keep button.
 *
 * The interval switch is DRAWN in every plan row but there is only ONE of it, so
 * flipping any row flips them all and the list is always comparing plans on the
 * same term. It drives both paths: for a buyer it picks which price the checkout
 * opens on, and for a subscriber it's how they move between monthly and
 * bi-annual. It starts on whatever they're already billed at, so the rows read
 * as their current bill until they deliberately change it.
 */
export default function ChangePlanSection({ status, busy, onRefresh, onStartCheckout }) {
  const [confirm, setConfirm] = useState(null); // { plan, mode } | null
  const [submitting, setSubmitting] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  // Seeded from the live subscription so a bi-annual subscriber doesn't open the
  // page being quoted monthly prices they aren't on.
  const [billingInterval, setBillingInterval] = useState(status.interval || "monthly"); // named to avoid shadowing the global setInterval

  const currentPlan = status.plan;
  const isPaid =
    currentPlan !== "free" &&
    (status.subscriptionStatus === "active" || status.subscriptionStatus === "canceling");
  const pendingPlan = status.pendingPlan;
  const pendingInterval = status.pendingInterval;
  const rank = (id) => status.plans.findIndex((p) => p.id === id);
  const byId = (id) => status.plans.find((p) => p.id === id);

  const [quote, setQuote] = useState(null);

  const changePlan = async (body) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/billing/change-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.message || data.error || "Couldn't change your plan.");
        return;
      }
      setConfirm(null);
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const current = byId(currentPlan);
  const target = confirm ? byId(confirm.plan) : null;
  const delta = target && current ? target.credits - current.credits : 0;

  const liveInterval = status.interval || "monthly";
  // Only honour the switch when a semi-annual price is actually configured server
  // side, otherwise it would open a checkout that 503s.
  const semiAnnualOffered = status.plans.some((p) => p.options?.semiannual);
  const shownInterval = semiAnnualOffered ? billingInterval : "monthly";
  // A subscriber who moved the switch off their current interval is asking to
  // switch billing, which is a different action from switching tier.
  const intervalChanged = isPaid && shownInterval !== liveInterval;

  // What Stripe would actually charge for the change being confirmed. Fetched when
  // the modal opens, because "the prorated difference" is an honest description of
  // a $60 tier upgrade and a misleading one of a $596 switch to bi-annual — the
  // user should approve the number, not a phrase. Declared after shownInterval
  // because the dependency array reads it during render.
  useEffect(() => {
    if (!confirm) {
      setQuote(null);
      return undefined;
    }
    let live = true;
    setQuote(null);
    fetch("/api/billing/preview-change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetPlan: confirm.plan, targetInterval: shownInterval }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setQuote(d))
      // A failed quote must never block the change — the copy falls back to
      // describing the charge instead of naming it.
      .catch(() => live && setQuote(null));
    return () => {
      live = false;
    };
  }, [confirm, shownInterval]);

  // Quote the interval the change will actually land on — the clicked row's,
  // since a tier change carries it. Quoting monthly to someone moving to
  // bi-annual would name a charge they'll never see.
  //
  // The rows now state the term charge too, so this is a confirmation of a
  // figure the user has already read rather than the first sight of it. Keep the
  // two in agreement by leaving both on describePrice().
  const targetOption = target?.options?.[shownInterval] || target?.options?.monthly;
  const targetPriceLabel = targetOption
    ? describePrice(targetOption).charge
    : `$${target?.priceUsd} a month`;

  // Four kinds of change, and each has to say plainly WHEN it happens and what it
  // costs. The two that take effect now are charged immediately; the two that
  // wait leave the current plan and credits alone until the renewal date.
  const switchDate = fmtDate(status.renewsOn || status.periodEnd);
  // Stripe's own figure once it lands, and the vaguer phrasing until then (or if
  // the quote failed). Never invented locally — the number the user approves has
  // to be the number the charge uses.
  const dueToday =
    quote?.immediate && quote.amountDueUsd != null
      ? `$${quote.amountDueUsd.toFixed(2)}`
      : null;
  const chargeSentence = dueToday
    ? `You'll be charged ${dueToday} today`
    : "You'll be charged the prorated difference for the rest of this billing period";

  const COPY = {
    upgrade: {
      title: `Upgrade to ${target?.label}`,
      body: `${chargeSentence}, and we'll add ${fmt(delta)} credits to your balance right away. Your plan then renews at ${targetPriceLabel}.`,
      cta: "Upgrade now",
    },
    downgrade: {
      title: `Switch to ${target?.label}`,
      body: `You'll switch to ${target?.label} on ${switchDate}. You keep your current credits until then. From that date you get ${fmt(target?.credits)} credits a month at ${targetPriceLabel}.`,
      cta: "Schedule switch",
    },
    interval_up: {
      title: "Switch to bi-annual billing",
      body: `${chargeSentence}, less credit for the time you've already paid for. Your next charge is ${
        quote?.termEnd ? fmtDate(quote.termEnd) : "6 months later"
      }, then ${targetPriceLabel}. Your credits don't change: you still get ${fmt(target?.credits)} every month.`,
      cta: "Switch now",
    },
    interval_down: {
      title: "Switch to monthly billing",
      body: `You've already paid through ${switchDate}, so nothing changes until then. From that date you'll be billed ${targetPriceLabel}. Your credits don't change: you still get ${fmt(target?.credits)} every month.`,
      cta: "Schedule switch",
    },
  };
  const copy = COPY[confirm?.mode] || COPY.upgrade;

  return (
    <div className="rounded-2xl border border-silver/30 p-5">
      {/* Heading and its sentence travel together in one column so the offer on
          the right has a block to sit beside rather than a single line to crowd.
          It used to sit level with "Plans" alone, which put a solid plum bar a
          few pixels off the heading and a few more off the sentence under it. */}
      <div className="flex items-start justify-between gap-8">
        <div className="min-w-0">
          <div className="font-medium text-ink">Plans</div>
          <div className="mt-1 text-sm text-slate">
            Every plan gets the full team and the same models. The difference is monthly credits.
          </div>
        </div>
        {/* Same plum bar as the floating offer, so it reads as the same thing in
            a second place — countdown lifted out to its own pill above it there
            and here alike, which leaves the bar one clean line of type. Gated on
            the same server-side eligibility, so it never offers a first-term
            refund to someone who already had one. */}
        {status.challengeEligible ? (
          <div className="flex shrink-0 flex-col items-end gap-2">
            <ChallengeCountdown expiresAt={status.challengeExpiresAt} />
            <button
              type="button"
              onClick={() => setChallengeOpen(true)}
              className="flex items-center gap-2 rounded-full bg-plum px-3.5 py-1.5 text-xs font-semibold text-on-plum transition-colors duration-200 hover:bg-plum/90"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot" />
              {CHALLENGE.widget.bar}
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-6 space-y-2.5">
        {status.plans.map((plan) => {
          const isCurrent = isPaid && plan.id === currentPlan;
          const isPendingTarget = pendingPlan === plan.id;
          const isUpgrade = isPaid && rank(plan.id) > rank(currentPlan);
          // Credits multiple vs the cheapest plan (plans is sorted cheapest first).
          const baseCredits = status.plans[0]?.credits || 0;
          const multiple = baseCredits ? Math.round(plan.credits / baseCredits) : 1;
          // Fall back to the monthly option, then to the bare price, so a plan
          // whose semi-annual price isn't configured still renders a number.
          const option = plan.options?.[shownInterval] || plan.options?.monthly;
          const price = option
            ? describePrice(option)
            : { perMonth: plan.priceUsd };
          // Read off the semi-annual option on BOTH intervals, so the line has
          // something to fade in from instead of appearing out of nothing. It
          // carries the full 6-month charge: the row's own number is per-month
          // on either interval, so the amount billed is otherwise unstated.
          const termLabel = plan.options?.semiannual
            ? describePrice(plan.options.semiannual).termLabel
            : null;
          return (
            <div
              key={plan.id}
              className={`flex items-center justify-between gap-4 rounded-xl border p-4 ${
                isCurrent ? "border-plum/40 bg-plum/5" : "border-silver/40"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-ink">{plan.label}</span>
                  {multiple > 1 ? (
                    <span className="rounded-full bg-plum/10 px-2 py-0.5 text-xs font-medium text-plum">
                      {multiple}x usage
                    </span>
                  ) : null}
                  {isCurrent ? <span className="text-xs font-medium text-plum">Current</span> : null}
                  {isPendingTarget ? (
                    <span className="text-xs font-medium text-slate">
                      Starts {fmtDate(status.renewsOn || status.periodEnd)}
                    </span>
                  ) : null}
                </div>
                {/* leading-[1.1] on the sibling: a digit column is bottom-aligned
                    rather than baseline-aligned, so the text beside it has to
                    share the ticker's line-height or it rides a pixel high. */}
                <div className="mt-0.5 flex flex-wrap items-end gap-x-1 text-sm text-slate">
                  <RollingNumber value={price.perMonth} prefix="$" className="text-ink" />
                  <span className="leading-[1.1]">
                    /month · {fmt(plan.credits)} credits a month
                  </span>
                </div>
                {termLabel ? (
                  <div className="mt-2.5">
                    <BillingIntervalSwitch
                      value={shownInterval}
                      onChange={setBillingInterval}
                      terms={termLabel}
                      disabled={busy || submitting}
                    />
                  </div>
                ) : null}
              </div>
              <div className="shrink-0">
                {isCurrent ? (
                  // Same tier — the only thing left to change is how often they're
                  // billed, and only once they've moved this row's switch off it.
                  intervalChanged ? (
                    <Button
                      variant={shownInterval === "semiannual" ? "primary" : "outline-plum"}
                      disabled={busy || submitting}
                      onClick={() =>
                        setConfirm({
                          plan: plan.id,
                          mode: shownInterval === "semiannual" ? "interval_up" : "interval_down",
                        })
                      }
                    >
                      {shownInterval === "semiannual" ? "Switch to bi-annual" : "Switch to monthly"}
                    </Button>
                  ) : null
                ) : !isPaid ? (
                  <Button
                    variant="outline-plum"
                    disabled={busy}
                    onClick={() => onStartCheckout(plan.id, shownInterval)}
                  >
                    Choose
                  </Button>
                ) : isPendingTarget ? (
                  <span className="text-sm text-slate">Scheduled</span>
                ) : (
                  <Button
                    variant={isUpgrade ? "primary" : "outline-plum"}
                    disabled={busy || submitting}
                    onClick={() => setConfirm({ plan: plan.id, mode: isUpgrade ? "upgrade" : "downgrade" })}
                  >
                    {isUpgrade ? "Upgrade" : "Switch"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {pendingPlan || pendingInterval ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-plum/5 px-4 py-3 text-sm">
          <span className="text-ink">
            {/* Names whichever of the two actually changes, so an interval-only
                switch doesn't announce a move to the plan they're already on. */}
            You switch to{" "}
            {[
              pendingPlan ? byId(pendingPlan)?.label : null,
              pendingInterval ? (pendingInterval === "semiannual" ? "bi-annual billing" : "monthly billing") : null,
            ]
              .filter(Boolean)
              .join(" on ")}{" "}
            on {fmtDate(status.renewsOn || status.periodEnd)}. Nothing changes until then.
          </span>
          <button
            type="button"
            disabled={submitting}
            onClick={() => changePlan({ action: "cancel_downgrade" })}
            className="shrink-0 text-plum hover:underline disabled:opacity-50"
          >
            Undo
          </button>
        </div>
      ) : null}

      <Modal
        isOpen={!!confirm}
        onClose={() => (submitting ? null : setConfirm(null))}
        title={copy.title}
        maxWidth="max-w-sm"
      >
        <p className="text-sm text-slate">{copy.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" disabled={submitting} onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            // Always send the interval too. When the toggle wasn't touched it
            // equals what they're on and the server treats it as a no-op; when it
            // was, a tier change carries the new billing period with it.
            onClick={() => changePlan({ targetPlan: confirm.plan, targetInterval: shownInterval })}
          >
            {copy.cta}
          </Button>
        </div>
      </Modal>

      {/* No CTA passed on purpose: the plans it would send them to are already
          on screen behind this. */}
      <ChallengeModal isOpen={challengeOpen} onClose={() => setChallengeOpen(false)} />
    </div>
  );
}
