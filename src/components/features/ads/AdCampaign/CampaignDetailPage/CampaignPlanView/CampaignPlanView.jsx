"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import {
  hasStrategy, readAngles, readAudience, readBenchmarks, readMonitoringPlan, readStrategyFacts,
} from "@/lib/ads/plan/readCampaignStrategy";
import ReportSection from "./ReportSection";
import StrategyFacts from "./StrategyFacts";
import Roadmap from "./Roadmap";
import AnglesTested, { audienceNote } from "./AnglesTested";
import Benchmarks from "./Benchmarks";
import Monitoring from "./Monitoring";
import PlanEmpty, { PlanLoading } from "./PlanStates";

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

  // The header line is the Summary in one breath, so a glance at the top answers it.
  const meta = [
    facts.durationDays && `${facts.durationDays} days`,
    facts.dailyBudgetCents && `${money(facts.dailyBudgetCents)} a day`,
    facts.totalSpendCents && `${money(facts.totalSpendCents)} total`,
    angles.length > 0 && `${angles.length} ad angle${angles.length === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <article className="max-w-[50rem] px-8 pt-8 pb-12 @max-[560px]:px-4 @max-[560px]:pt-5">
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
      </ReportSection>

      <ReportSection heading="Timeline">
        <Roadmap planData={planData} />
      </ReportSection>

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
    </article>
  );
}
