"use client";

import { getPlan } from "@/data/plans";

const STATUS_BADGES = {
  active: { label: "Active", color: "bg-emerald-500/20 text-emerald-700" },
  trialing: { label: "Trial", color: "bg-grape/20 text-grape" },
  past_due: { label: "Past Due", color: "bg-apricot/20 text-apricot" },
  canceled: { label: "Canceled", color: "bg-silver/40 text-slate" },
  free: { label: "Free", color: "bg-grape/20 text-grape" },
};

export default function CurrentPlanCard({ subscription, onManage }) {
  const { plan, status, trialEndsAt, isTrialing, hasStripeCustomer } = subscription;
  const planConfig = getPlan(plan);
  const badge = STATUS_BADGES[status] || STATUS_BADGES.free;

  const trialDaysLeft = isTrialing && trialEndsAt
    ? Math.max(0, Math.ceil((new Date(trialEndsAt) - new Date()) / (1000 * 60 * 60 * 24)))
    : null;

  const tooltipText = planConfig.isTrialPlan
    ? `${planConfig.dailyTokenCap.toLocaleString()} tokens/day for ${planConfig.trialDays} days`
    : `${planConfig.dailyTokenCap.toLocaleString()} tokens/day`;

  return (
    <div className="mb-8">
      <div className="flex items-center gap-3 mb-1">
        <div className="group relative">
          <h3 className="text-base font-medium text-ink cursor-default">{planConfig.name}</h3>
          <span
            className="absolute left-0 bottom-full mb-2
                       whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium
                       bg-coal text-cream shadow-lg
                       opacity-0 pointer-events-none
                       group-hover:opacity-100
                       transition-opacity duration-150 z-10"
          >
            {tooltipText}
          </span>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-md ${badge.color}`}>{badge.label}</span>
      </div>

      {planConfig.price > 0 && (
        <p className="text-sm text-slate">${planConfig.price}/mo</p>
      )}

      {trialDaysLeft !== null && (
        <p className="text-sm text-grape mt-1">
          Trial ends in {trialDaysLeft} day{trialDaysLeft !== 1 ? "s" : ""}
        </p>
      )}

      {hasStripeCustomer && (
        <button
          onClick={onManage}
          className="mt-3 text-sm text-plum hover:text-plum/80 underline underline-offset-2 transition-colors"
        >
          Manage subscription
        </button>
      )}
    </div>
  );
}
