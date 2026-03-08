"use client";

import { motion } from "motion/react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import BriefSummary from "./BriefSummary";
import GoalSection from "./GoalSection";
import BudgetReachSection from "./BudgetReachSection";
import CreativeSection from "./CreativeSection";
import OptimizationTracker from "./OptimizationTracker";
import AdvancedDetails from "./AdvancedDetails";

export default function PlanBriefView({ plan, assets, onBackToChat, onApprove, onPush, onUpdate }) {
  if (!plan) return null;

  const status = plan.status || "draft";
  const canApprove = status === "draft";
  const canPush = status === "approved";
  const pd = plan.plan_data || {};
  const logoUrl = assets?.find((a) => a.isLogo || a.assetCategory === "logo")?.url || null;

  return (
    <motion.div
      key="plan-brief"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex-1 flex flex-col overflow-hidden min-h-0"
    >
      <div className="flex-shrink-0 px-6 pt-4 pb-2">
        <button
          type="button"
          onClick={onBackToChat}
          className="flex items-center gap-1.5 text-sm text-slate hover:text-ink transition-colors"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          Back to Chat
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-6">
        <div className="max-w-2xl mx-auto space-y-8 py-6">
          <BriefSummary plan={plan} data={pd} logoUrl={logoUrl} onUpdate={onUpdate} />
          <hr className="border-slate/8" />
          <GoalSection plan={plan} data={pd} onUpdate={onUpdate} />
          <hr className="border-slate/8" />
          <BudgetReachSection plan={plan} data={pd} onUpdate={onUpdate} />
          <hr className="border-slate/8" />
          <CreativeSection plan={plan} data={pd} />
          <hr className="border-slate/8" />
          <OptimizationTracker plan={plan} data={pd} />
          <hr className="border-slate/8" />
          <AdvancedDetails plan={plan} data={pd} />

          {(canApprove || canPush) && (
            <div className="flex items-center gap-3 pt-2 pb-8">
              {canApprove && (
                <button
                  type="button"
                  onClick={onApprove}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg bg-sky text-paper hover:bg-sky/90 transition-colors"
                >
                  Approve Plan
                </button>
              )}
              {canPush && (
                <button
                  type="button"
                  onClick={onPush}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors"
                >
                  Push to Meta
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
