"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import {
  hasStrategy, readAngles, readAudience, readBenchmarks, readMonitoringPlan, readRoadmap, readStrategyFacts,
} from "@/lib/ads/plan/readCampaignStrategy";
import ReportSection from "./ReportSection";
import StrategyFacts from "./StrategyFacts";
import OfferNote from "./OfferNote";
import Roadmap from "./Roadmap";
import Milestones from "./Milestones";
import AnglesTested, { audienceNote } from "./AnglesTested";
import Benchmarks from "./Benchmarks";
import Monitoring from "./Monitoring";
import PlanGoal from "./PlanGoal";
import PlanEmpty, { PlanLoading } from "./PlanStates";
import PriorKnowledge from "../PriorKnowledge";
import { usePriorKnowledge } from "@/hooks/usePriorKnowledge";

/**
 * The Campaign Plan: what runs, in what order, what it is measured against, and what
 * gets checked. Read, not sold, so every section is a plain name and a table.
 *
 * ⚠️ Nothing here is aspirational. Phases come from the campaign's real checkpoints,
 * angles from the cohort actually being built, benchmarks from cited bands, and checks
 * from the same function the daily cron evaluates.
 */
export default function CampaignPlanView({ plan, creatives = [], product = null, loading = false }) {
  const { money } = useMoney();
  const planData = plan?.plan_data || null;

  if (loading) return <PlanLoading />;
  if (!hasStrategy(planData)) return <PlanEmpty />;

  const angles = readAngles(creatives);
  const facts = readStrategyFacts(planData, product);
  const b = readBenchmarks(planData);
  const hasBenchmarks = b.rows.length > 0 || !!b.projectedCostLowCents;
  const hasChecks = readMonitoringPlan(planData).length > 0;
  // ⚠️ Gated like every other section. Roadmap draws nothing without a flight
  // length, so an ungated heading left an empty "Timeline" on the page — which
  // only ever happened on a hand-built draft, where the schedule is blank until
  // the owner sets it. A heading with nothing under it reads as a section that
  // failed to load, not as one with nothing to say.
  const hasTimeline = !!readRoadmap(planData);

  // The header line is the Summary in one breath, so a glance at the top answers it.
  const meta = [
    facts.durationDays && `${facts.durationDays} days`,
    facts.dailyBudgetCents && `${money(facts.dailyBudgetCents)} a day`,
    facts.totalSpendCents && `${money(facts.totalSpendCents)} total`,
    angles.length > 0 && `${angles.length} ad angle${angles.length === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <article>
      <header>
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink">Campaign Plan</h1>
        {meta.length > 0 && (
          <p className="mt-1.5 text-[13.5px] tabular-nums text-slate">
            {meta.map((m, i) => (
              <span key={m}>{i > 0 && <span className="px-1.5 text-silver" aria-hidden="true">·</span>}{m}</span>
            ))}
          </p>
        )}
      </header>

      <ReportSection heading="Summary">
        <StrategyFacts planData={planData} product={product} angleCount={angles.length} />
        <OfferNote offer={planData.offer} />
      </ReportSection>

      {/*
        Directly under the Summary, above everything else, because it is the decision the
        rest of the page supports. It renders nothing without a plan to price, so a
        hand-built draft stays clean.
      */}
      <PlanGoal planData={planData} />

      {hasTimeline && (
        <ReportSection heading="When you'll know" note="Results decide when a call happens, so these days follow from the budget rather than a calendar.">
          <Roadmap planData={planData} />
          <Milestones planData={planData} />
        </ReportSection>
      )}

      {angles.length > 0 && (
        <ReportSection heading="Ad angles" count={angles.length} note={audienceNote(readAudience(planData, angles))}>
          <AnglesTested angles={angles} />
        </ReportSection>
      )}

      {hasBenchmarks && (
        <ReportSection heading="Benchmarks to watch for" note="Published ranges for this category. A number outside its range needs a look.">
          <Benchmarks planData={planData} />
        </ReportSection>
      )}

      {hasChecks && (
        <ReportSection heading="Monitoring plan" note="Checked every morning once live. Nothing changes without your approval.">
          <Monitoring planData={planData} />
        </ReportSection>
      )}

      <PriorKnowledgeSection planData={planData} />
    </article>
  );
}

/**
 * What this product's past campaigns already settled.
 *
 * It reads here, next to the plan it shaped, rather than beside the settings
 * form: a buyer weighing whether to trust these numbers wants to know what the
 * last run proved. Renders nothing for a product with no completed campaigns,
 * so a first plan stays clean.
 */
function PriorKnowledgeSection({ planData }) {
  const productId = planData?.product_focus?.product_id || planData?.product_id || null;
  const objective = planData?.campaigns?.[0]?.objective || planData?.objective || null;
  const priors = usePriorKnowledge(productId, objective);
  if (!priors) return null;
  return (
    <ReportSection heading="What this product has done before">
      <PriorKnowledge priors={priors} />
    </ReportSection>
  );
}
