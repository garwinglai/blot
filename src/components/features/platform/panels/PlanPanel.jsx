"use client";

import { usePlan } from "@/hooks/usePlan";
import { useAssets } from "@/hooks";
import PlanBriefView from "@/components/features/home/PlanBriefView";

export default function PlanPanel({ planId }) {
  const { assets } = useAssets();
  const { plan, isLoading, error, updatePlan, approvePlan, pushToMeta, mutate } = usePlan(planId);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-6 h-6 border-2 border-sky border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate">Loading campaign plan...</p>
        </div>
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center space-y-3">
          <p className="text-sm text-apricot font-medium">Failed to load campaign plan</p>
          <p className="text-xs text-slate">{error?.message || "Plan not found"}</p>
          <button
            type="button"
            onClick={() => mutate?.()}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky text-paper hover:bg-sky/90 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <PlanBriefView
      plan={plan}
      assets={assets}
      onApprove={approvePlan}
      onPush={pushToMeta}
      onUpdate={updatePlan}
    />
  );
}
