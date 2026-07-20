"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : "period end");
const fmt = (n) => (n || 0).toLocaleString();

/**
 * Plan chooser for the billing tab. Free/lapsed users buy via Checkout
 * (onStartCheckout); active subscribers upgrade (immediate, prorated + full credit
 * delta) or downgrade (scheduled at period end) through /api/billing/change-plan.
 * A scheduled downgrade shows a "switches on <date>" note with a Keep button.
 */
export default function ChangePlanSection({ status, busy, onRefresh, onStartCheckout }) {
  const [confirm, setConfirm] = useState(null); // { plan, mode } | null
  const [submitting, setSubmitting] = useState(false);

  const currentPlan = status.plan;
  const isPaid =
    currentPlan !== "free" &&
    (status.subscriptionStatus === "active" || status.subscriptionStatus === "canceling");
  const pendingPlan = status.pendingPlan;
  const rank = (id) => status.plans.findIndex((p) => p.id === id);
  const byId = (id) => status.plans.find((p) => p.id === id);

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

  return (
    <div className="rounded-2xl border border-silver/30 p-5">
      <div className="font-medium text-ink">Plans</div>
      <div className="text-sm text-slate mt-0.5 mb-4">
        Every plan gets the full team and every model. The difference is monthly credits.
      </div>

      <div className="space-y-2.5">
        {status.plans.map((plan) => {
          const isCurrent = isPaid && plan.id === currentPlan;
          const isPendingTarget = pendingPlan === plan.id;
          const isUpgrade = isPaid && rank(plan.id) > rank(currentPlan);
          // Credits multiple vs the cheapest plan (plans is sorted cheapest first).
          const baseCredits = status.plans[0]?.credits || 0;
          const multiple = baseCredits ? Math.round(plan.credits / baseCredits) : 1;
          return (
            <div
              key={plan.id}
              className={`flex items-center justify-between gap-4 rounded-xl border p-4 ${
                isCurrent ? "border-plum/40 bg-plum/5" : "border-silver/40"
              }`}
            >
              <div>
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
                      Starts {fmtDate(status.periodEnd)}
                    </span>
                  ) : null}
                </div>
                <div className="text-sm text-slate mt-0.5">
                  ${plan.priceUsd}/month · {fmt(plan.credits)} credits a month
                </div>
              </div>
              <div className="shrink-0">
                {isCurrent ? null : !isPaid ? (
                  <Button variant="outline-plum" disabled={busy} onClick={() => onStartCheckout(plan.id)}>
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

      {pendingPlan ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-plum/5 px-4 py-3 text-sm">
          <span className="text-ink">
            You switch to {byId(pendingPlan)?.label} on {fmtDate(status.periodEnd)}. You keep your
            current credits until then.
          </span>
          <button
            type="button"
            disabled={submitting}
            onClick={() => changePlan({ action: "cancel_downgrade" })}
            className="shrink-0 text-plum hover:underline disabled:opacity-50"
          >
            Keep {current?.label}
          </button>
        </div>
      ) : null}

      <Modal
        isOpen={!!confirm}
        onClose={() => (submitting ? null : setConfirm(null))}
        title={confirm?.mode === "upgrade" ? `Upgrade to ${target?.label}` : `Switch to ${target?.label}`}
        maxWidth="max-w-sm"
      >
        {confirm?.mode === "upgrade" ? (
          <p className="text-sm text-slate">
            You&apos;ll be charged the prorated difference for the rest of this billing period, and we&apos;ll
            add {fmt(delta)} credits to your balance right away. Your plan then renews at ${target?.priceUsd}/month.
          </p>
        ) : (
          <p className="text-sm text-slate">
            You&apos;ll switch to {target?.label} on {fmtDate(status.periodEnd)}. You keep your current
            credits until then. From that date you get {fmt(target?.credits)} credits a month at ${target?.priceUsd}/month.
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" disabled={submitting} onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={() => changePlan({ targetPlan: confirm.plan })}
          >
            {confirm?.mode === "upgrade" ? "Upgrade now" : "Schedule switch"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
