"use client";

import { getPaidPlans, getPlan } from "@/data/plans";
import { Button } from "@/components/ui";

export default function PlanSelector({ currentPlan, subscriptionStatus, onSelect, loading }) {
  const plans = getPaidPlans();
  const currentPlanData = getPlan(currentPlan);
  const isOnTrial = currentPlanData?.isTrialPlan;

  return (
    <div className="mb-8">
      <h3 className="text-sm text-slate uppercase tracking-wide mb-3">Plans</h3>

      {isOnTrial && (
        <p className="text-xs text-slate mb-3">
          After your free trial ends you&apos;ll be moved to the{" "}
          <span className="text-ink font-medium">Starter</span> plan.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {plans.map((plan) => {
          const isCurrent = plan.id === currentPlan;

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 transition-colors ${
                isCurrent
                  ? "border-plum/50 bg-plum/5"
                  : "border-silver/40 hover:border-silver/70"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-medium text-ink">{plan.name}</h4>
                {isCurrent && (
                  <span className="text-xs text-plum bg-plum/10 px-2 py-0.5 rounded-md">Current</span>
                )}
              </div>

              <p className="text-xs text-slate mb-3">{plan.description}</p>

              <div className="flex items-baseline gap-1 mb-1">
                <span className="text-lg font-semibold text-ink">${plan.price}</span>
                <span className="text-xs text-slate">/mo</span>
              </div>

              <p className="text-xs text-slate mb-3">
                {plan.dailyTokenCap.toLocaleString()} tokens/day
              </p>

              {!isCurrent && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onSelect(plan.id)}
                  disabled={loading}
                  loading={loading}
                  className="w-full"
                >
                  Select Plan
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
