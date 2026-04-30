"use client";

import { SparklesIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";
import PlanBrief from "../PlanBriefView/PlanBrief";
import InferredPlanView from "./InferredPlanView";

/**
 * PlanTab — empty / loading / failed / analyzed router for the Plan tab.
 *
 * Empty state (no plan): "Want Blot to analyze plan?" CTA matching the
 * Overview Summary's empty state.
 * Analyzing: spinner.
 * Failed: error + retry.
 * Analyzed:
 *   - meta_inferred → InferredPlanView (compact playbook-grounded view)
 *   - blot_authored → PlanBrief
 */
export default function PlanTab({ campaign }) {
  const metaCampaignId = campaign?.id || null;
  const { plan, isLoading, analyze, isAnalyzing, analyzeError } = useCampaignPlan(metaCampaignId);

  if (isLoading) {
    return <LoadingPanel text="Loading plan…" />;
  }

  if (isAnalyzing) {
    return <LoadingPanel text="Blot is analyzing this campaign…" />;
  }

  if (plan?.analysis_state === "failed") {
    return (
      <FailedPanel
        message={plan.analysis_error || "Analysis failed."}
        onRetry={analyze}
      />
    );
  }

  // No plan row, OR plan exists but never analyzed (legacy edge case).
  const noPlanData = !plan || (plan.source === "meta_inferred" && !plan.plan_data?.assessment);

  if (noPlanData) {
    return <EmptyPanel onAnalyze={analyze} error={analyzeError} />;
  }

  // Analyzed — branch by plan source.
  if (plan.source === "meta_inferred") {
    return <InferredPlanView plan={plan} onReanalyze={analyze} isAnalyzing={isAnalyzing} />;
  }

  // blot_authored → existing chat-pipeline plan view.
  return <PlanBrief plan={plan} />;
}

function EmptyPanel({ onAnalyze, error }) {
  return (
    <div className="max-w-xl mx-auto pt-12 text-center">
      <SparklesIcon className="w-6 h-6 text-plum/60 mx-auto mb-3" />
      <h2 className="text-lg font-semibold text-ink mb-1">No plan yet</h2>
      <p className="text-sm text-slate mb-4 leading-relaxed">
        Let Blot analyze your campaign and strategize what to do next.
      </p>
      {error && <p className="text-[12px] text-apricot mb-3">{error}</p>}
      <button
        type="button"
        onClick={onAnalyze}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-plum bg-plum/10 hover:bg-plum/15 transition-colors px-4 py-2 rounded-md"
      >
        <SparklesIcon className="w-4 h-4" />
        Analyze now
      </button>
    </div>
  );
}

function LoadingPanel({ text }) {
  return (
    <div className="max-w-xl mx-auto pt-12 text-center">
      <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
      <p className="text-sm text-slate">{text}</p>
    </div>
  );
}

function FailedPanel({ message, onRetry }) {
  return (
    <div className="max-w-xl mx-auto pt-12 text-center">
      <h2 className="text-lg font-semibold text-ink mb-1">Analysis failed</h2>
      <p className="text-sm text-slate mb-4">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="text-[13px] font-medium text-plum bg-plum/10 hover:bg-plum/15 transition-colors px-4 py-2 rounded-md"
      >
        Try again
      </button>
    </div>
  );
}
