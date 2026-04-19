"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import VerdictHero from "./VerdictHero";
import StrategySection from "./StrategySection";
import GamePlanSection from "./GamePlanSection";
import ShowTheMath from "./ShowTheMath";
import CreativeCapacityCard from "./CreativeCapacityCard";
import AdvancedDetails from "./AdvancedDetails";
import CampaignStructureSection from "./CampaignStructureSection";
import BudgetEditModal from "./BudgetEditModal";
import PlanFooter from "./PlanFooter";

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
      if (result?.blocked) setPushResult(result);
    } catch (err) {
      setPushResult({ error: err.message });
    }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto px-6">
        <div className="max-w-2xl mx-auto space-y-8 py-6">
          {/* Campaign name + status */}
          <PlanHeader plan={plan} data={pd} />

          {/* Section 1: Verdict + funnel */}
          <VerdictHero
            predictions={pd.predictions}
            dashboard={dashboard}
            onEditBudget={() => setEditingBudget(true)}
            planData={pd}
          />

          {/* Section 2: Strategy decisions */}
          <StrategySection data={pd} dashboard={dashboard} />

          {/* Section 2.5: Campaign structure (Phase 4B) */}
          {pd.campaigns && <CampaignStructureSection data={pd} />}

          {/* Section 3: Game plan timeline */}
          <GamePlanSection data={pd} />

          {/* Section 4: Creative capacity + images */}
          <CreativeCapacityCard data={pd} />

          {/* Section 5: Show the math (collapsed) */}
          <hr className="border-slate/8" />
          <ShowTheMath data={pd} dashboard={dashboard} />

          {/* Advanced details (ad sets, geo, schedule) */}
          <hr className="border-slate/8" />
          <AdvancedDetails plan={plan} data={pd} />
        </div>
      </div>

      <BudgetEditModal open={editingBudget} onClose={() => setEditingBudget(false)} plan={plan} data={pd} onUpdate={onUpdate} />

      <PlanFooter
        approving={approving}
        approveResult={approveResult}
        pushResult={pushResult}
        canApprove={canApprove}
        canPush={canPush}
        onApprove={handleApprove}
        onPush={handlePush}
        verdict={pd.predictions?.verdict}
      />
    </div>
  );
}

const STATUS_STYLES = {
  draft: "bg-slate/10 text-slate",
  approved: "bg-emerald/10 text-emerald",
  pushed: "bg-plum/10 text-plum",
};

function PlanHeader({ plan, data }) {
  const status = plan?.status || "draft";
  const name = data?.campaign_name || "Campaign Plan";

  return (
    <div className="flex items-center gap-2.5">
      <h2 className="text-2xl font-semibold text-ink">{name}</h2>
      <span className={`text-[11px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${STATUS_STYLES[status] || STATUS_STYLES.draft}`}>
        {status}
      </span>
    </div>
  );
}
