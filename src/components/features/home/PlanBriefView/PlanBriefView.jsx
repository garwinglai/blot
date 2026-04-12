"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import ViabilityWarning from "@/components/features/chat/ViabilityWarning";
import BriefSummary from "./BriefSummary";
import MetricCardsRow from "./MetricCardsRow";
import BudgetEditModal from "./BudgetEditModal";
import ProjectedOutcomes from "./ProjectedOutcomes";
import WhyThisPlan from "./WhyThisPlan";
import SafetyNet from "./SafetyNet";
import GoalSection from "./GoalSection";
import CreativeSection from "./CreativeSection";
import DecisionSplit from "./DecisionSplit";
import AdvancedDetails from "./AdvancedDetails";

export default function PlanBriefView({ plan, assets, onApprove, onPush, onUpdate }) {
  const [approving, setApproving] = useState(false);
  const [approveResult, setApproveResult] = useState(null);
  const [pushResult, setPushResult] = useState(null);
  const [editingBudget, setEditingBudget] = useState(false);

  const { brandKit } = useBrandKit();
  const pd = plan?.plan_data || {};
  const dashboard = usePlanDashboardData(pd, brandKit);

  if (!plan) return null;

  const status = plan.status || "draft";
  const canApprove = status === "draft" && !approving;
  const canPush = status === "approved" && !approving;
  const logoUrl = assets?.find((a) => a.isLogo || a.assetCategory === "logo")?.url || null;

  const showDataNudge = dashboard && !dashboard.funnel && !dashboard.marginPercent && !dashboard.safetyRules;

  async function handleApprove() {
    setApproving(true);
    try {
      const result = await onApprove();
      setApproveResult(result);
    } catch (err) {
      setApproveResult({ error: err.message });
    } finally {
      setApproving(false);
    }
  }

  async function handlePush() {
    setPushResult(null);
    try {
      const result = await onPush();
      if (result?.blocked) {
        setPushResult(result);
      }
    } catch (err) {
      setPushResult({ error: err.message });
    }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto px-6">
        <div className="max-w-2xl mx-auto space-y-8 py-6">
          <BriefSummary plan={plan} data={pd} logoUrl={logoUrl} onUpdate={onUpdate} />
          <HeadlineSentence dashboard={dashboard} onEdit={() => setEditingBudget(true)} />
          <MetricCardsRow dashboard={dashboard} onEdit={() => setEditingBudget(true)} />
          {pd.viability && (
            <>
              <ViabilityWarning viability={pd.viability} variant="full" />
              <hr className="border-slate/8" />
            </>
          )}
          <ProjectedOutcomes dashboard={dashboard} />
          <SafetyNet dashboard={dashboard} />
          {showDataNudge && <DataNudge />}
          <hr className="border-slate/8" />
          <WhyThisPlan dashboard={dashboard} data={pd} />
          <hr className="border-slate/8" />
          <DecisionSplit data={pd} />
          <hr className="border-slate/8" />
          <GoalSection plan={plan} data={pd} onUpdate={onUpdate} />
          <hr className="border-slate/8" />
          <CreativeSection plan={plan} data={pd} />
          <hr className="border-slate/8" />
          <AdvancedDetails plan={plan} data={pd} />
        </div>
      </div>

      <BudgetEditModal open={editingBudget} onClose={() => setEditingBudget(false)} plan={plan} data={pd} onUpdate={onUpdate} />

      <PlanFooter approving={approving} approveResult={approveResult} pushResult={pushResult} canApprove={canApprove} canPush={canPush} onApprove={handleApprove} onPush={handlePush} verdict={pd.predictions?.verdict} />
    </div>
  );
}

function HeadlineSentence({ dashboard, onEdit }) {
  if (!dashboard) return null;
  const { totalSpendCents, durationDays, targetRoas, targetCpaCents } = dashboard;
  const spend = `$${Math.round(totalSpendCents / 100)}`;
  let sentence = `Your campaign will spend ${spend} over ${durationDays} days`;
  if (targetRoas) sentence += ` targeting a ${targetRoas.toFixed(1)}x return`;
  else if (targetCpaCents) sentence += ` targeting $${Math.round(targetCpaCents / 100)} per sale`;
  sentence += ".";

  return (
    <div className="flex items-baseline justify-between gap-4">
      <p className="text-base sm:text-base text-ink/70 leading-relaxed">{sentence}</p>
    </div>
  );
}

function DataNudge() {
  return (
    <div className="rounded-lg border border-dashed border-slate/20 px-4 py-3">
      <p className="text-[13px] text-slate">
        Add your profit margin and industry in{" "}
        <span className="font-medium text-ink/70">Brand Kit</span>{" "}
        to unlock projected outcomes, break-even analysis, and safety net guardrails.
      </p>
    </div>
  );
}

const VERDICT_LABELS = {
  green: "Projected profitable",
  amber: "Break-even is tight",
  red: "Projected below break-even",
};
const VERDICT_COLORS = {
  green: "text-emerald-600 bg-emerald-50",
  amber: "text-amber-600 bg-amber-50",
  red: "text-red-600 bg-red-50",
};

function PlanFooter({ approving, approveResult, pushResult, canApprove, canPush, onApprove, onPush, verdict }) {
  if (approving) {
    return (
      <div className="flex-shrink-0 border-t border-slate/8 px-6 py-4">
        <div className="max-w-2xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 text-sm text-slate">
            <div className="w-4 h-4 border-2 border-slate/30 border-t-ink rounded-full animate-spin" />
            Generating ad creatives... this takes 15-30 seconds
          </div>
        </div>
      </div>
    );
  }

  if (approveResult?.rendered_ads?.ads?.length > 0) {
    return (
      <div className="flex-shrink-0 border-t border-slate/8 px-6 py-4">
        <div className="max-w-2xl mx-auto space-y-3">
          <p className="text-sm font-medium text-ink">{approveResult.rendered_ads.totalPassed} ad variations generated</p>
          <div className="grid grid-cols-3 gap-2">
            {approveResult.rendered_ads.ads.slice(0, 6).map((ad) => (
              <a key={ad.id} href={ad.imageUrl} target="_blank" rel="noopener noreferrer"
                className="block aspect-square rounded-lg overflow-hidden border border-slate/10 hover:border-slate/30 transition-colors">
                <img src={ad.imageUrl} alt={ad.hookText?.slice(0, 40)} className="w-full h-full object-cover" />
              </a>
            ))}
          </div>
          {approveResult.rendered_ads.warnings?.length > 0 && (
            <p className="text-xs text-amber-600">{approveResult.rendered_ads.warnings.length} warnings</p>
          )}
        </div>
      </div>
    );
  }

  if (approveResult?.error) {
    return (
      <div className="flex-shrink-0 border-t border-slate/8 px-6 py-4">
        <div className="max-w-2xl mx-auto">
          <p className="text-sm text-red-600">Error: {approveResult.error}</p>
        </div>
      </div>
    );
  }

  // Push blocked by pre-launch checks
  if (pushResult?.blocked && pushResult.blockers?.length > 0) {
    return (
      <div className="flex-shrink-0 border-t border-apricot/20 bg-apricot/3 px-6 py-4">
        <div className="max-w-2xl mx-auto space-y-3">
          {pushResult.blockers.map((b, i) => (
            <div key={i} className="space-y-1.5">
              <p className="text-sm font-medium text-ink">{b.title}</p>
              <p className="text-[13px] text-ink/70">{b.reason}</p>
              {b.steps?.length > 0 && (
                <ol className="list-decimal list-inside space-y-0.5 text-[12px] text-ink/60">
                  {b.steps.map((s, j) => <li key={j}>{s}</li>)}
                </ol>
              )}
            </div>
          ))}
          <button type="button" onClick={onPush} className="px-4 py-2 text-sm font-medium rounded-lg border border-plum/30 text-plum hover:bg-plum/5 transition-colors">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (pushResult?.error) {
    return (
      <div className="flex-shrink-0 border-t border-slate/8 px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <p className="text-sm text-red-600">{pushResult.error}</p>
          <button type="button" onClick={onPush} className="px-4 py-2 text-sm font-medium rounded-lg border border-plum/30 text-plum hover:bg-plum/5 transition-colors">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if ((canApprove || canPush) && !approveResult?.rendered_ads) {
    return (
      <div className="flex-shrink-0 border-t border-slate/12 bg-paper/80 backdrop-blur-sm px-6 py-4 shadow-[0_-2px_8px_rgba(0,0,0,0.04)]">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {canApprove && (
              <p className="text-sm text-slate/70">Once approved, we'll move onto creatives and hooks.</p>
            )}
            {verdict && VERDICT_LABELS[verdict] && (
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${VERDICT_COLORS[verdict]}`}>
                {VERDICT_LABELS[verdict]}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 ml-auto">
            {canApprove && (
              <button type="button" onClick={onApprove} className="px-5 py-2.5 text-sm font-medium rounded-lg bg-ink text-paper hover:bg-ink/80 transition-colors">
                Approve Plan
              </button>
            )}
            {canPush && (
              <button type="button" onClick={onPush} className="px-5 py-2.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors">
                Push to Meta
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
