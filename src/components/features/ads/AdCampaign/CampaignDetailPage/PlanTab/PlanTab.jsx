"use client";

import { SparklesIcon } from "@heroicons/react/24/outline";
import { mutate as swrMutate } from "swr";
import { useCampaignPlan } from "@/hooks/campaign";
import { isV5Plan } from "@/hooks/plan/planViewModel";
import PlanBrief from "../PlanBriefView/PlanBrief";
import InferredPlanView from "./InferredPlanView";
import { ReviewPromptCard } from "@/components/features/feedback";

/**
 * PlanTab — empty / loading / failed / analyzed router for the Plan tab.
 *
 * Empty state (no plan): "Want Blot to analyze plan?" CTA matching the
 * Overview Summary's empty state.
 * Analyzing: spinner.
 * Failed: error + retry.
 * Analyzed:
 *   - v5 plan (any source) → PlanBrief, which dispatches to PlanBriefV5.
 *     v5's full diagnostic surface (findings queue, per-ad cards, conflicts,
 *     V5Timeline, live funnel states) is the canonical view regardless of
 *     whether the plan was authored by Blot or inferred from a Meta-imported
 *     campaign — the v4 InferredPlanView's flat assessment is v4-only.
 *   - meta_inferred (v4) → InferredPlanView (compact playbook-grounded view)
 *   - blot_authored (v4) → PlanBrief
 */
export default function PlanTab({ campaign, isDraft = false, showComplianceAck = false, onComplianceAck }) {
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
    const handleAnalyze = () => {
      // ⚠️ /api/tutorial NOW, NOT /api/getting-started. The floating checklist
      // this used to feed is gone; the same milestone ticks the "analyze a
      // campaign" item above the composer in the welcome tutorial's chat. Same
      // column, same key, one reader.
      swrMutate("tutorial", async (current) => {
        await fetch("/api/tutorial", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: "campaign_analyzed" }),
        }).catch(() => {});
        return current
          ? { ...current, tasks: { ...current.tasks, campaign_analyzed: true } }
          : current;
      }, { revalidate: false });
      analyze();
    };
    return <EmptyPanel onAnalyze={handleAnalyze} error={analyzeError} />;
  }

  // The wizard footer (Approve plan / Push to Meta) is rendered by
  // CampaignDetailContent at the panel level so it sits flush against the
  // panel bottom. PlanBrief just renders the plan content.
  // cacheCampaignId is the SAME id useCampaignPlan keyed the SWR fetch on, so
  // plan edits write back to the key the plan was loaded under (otherwise the
  // PATCH persists but the UI shows stale values until reload).
  const briefProps = { showComplianceAck, onComplianceAck, cacheCampaignId: metaCampaignId };

  // v5 plans always render through PlanBrief → PlanBriefV5, regardless of
  // source. Meta-imported v5 plans should see the same diagnostic surface
  // as Blot-authored ones; the v4-only InferredPlanView is a fallback.
  //
  // All three analyzed views get the testimonial ask appended. This is the
  // other half of the chat mount: the campaign_analyzed milestone is stamped
  // from this page, so a user can hit the moment we care about without a chat
  // turn existing to hang a card on. The card self-hides unless eligible, and
  // both mounts share one SWR key so only one can ever be open.
  const analyzedView = isV5Plan(plan.plan_data) ? (
    <PlanBrief plan={plan} {...briefProps} />
  ) : plan.source === "meta_inferred" ? (
    <InferredPlanView plan={plan} onReanalyze={analyze} isAnalyzing={isAnalyzing} />
  ) : (
    <PlanBrief plan={plan} {...briefProps} />
  );

  return (
    <>
      {analyzedView}
      <ReviewPromptCard />
    </>
  );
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
