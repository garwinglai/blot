"use client";

import { DocumentTextIcon } from "@heroicons/react/24/outline";
import ViabilityWarning from "./ViabilityWarning";

const OBJECTIVE_LABELS = {
  SALES: "Drive sales (Sales)",
  LEADS: "Grow your customer list (Leads)",
  TRAFFIC: "Get more visitors (Traffic)",
  AWARENESS: "Get your brand noticed (Awareness)",
  ENGAGEMENT: "Boost engagement (Engagement)",
};

export default function PlanCard({ planData, onViewPlan, onRevise }) {
  if (!planData) return null;

  const name = planData.campaign_name || "Campaign Plan";
  const objective = OBJECTIVE_LABELS[planData.objective] || planData.objective || "";
  const budget = planData.budget_display || "";
  const summary = [objective, budget].filter(Boolean).join(" · ");
  const viability = planData.viability;
  const showWarning = viability && (viability.learningPhaseRisk === "high" || viability.learningPhaseRisk === "moderate");

  return (
    <div className="mt-4 space-y-2">
      {showWarning && <ViabilityWarning viability={viability} />}
      <div className="rounded-lg border border-sky/20 bg-sky/5 p-4">
        <div className="flex items-start gap-2.5 mb-3">
          <DocumentTextIcon className="w-5 h-5 text-sky shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-ink leading-snug">Campaign plan ready</p>
            <p className="text-[13px] text-slate mt-0.5 leading-snug">
              {name}{summary ? ` · ${summary}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onViewPlan}
            className="px-3.5 py-1.5 text-[13px] font-medium rounded-md bg-ink text-white hover:bg-ink/90 transition-colors"
          >
            View Plan
          </button>
          <button
            type="button"
            onClick={onRevise}
            className="px-3.5 py-1.5 text-[13px] font-medium rounded-md border border-slate/20 text-ink hover:bg-slate/5 transition-colors"
          >
            Revise
          </button>
        </div>
      </div>
    </div>
  );
}
