"use client";

import { useMemo } from "react";
import {
  hasStrategy, readAngles, readAudience, readBenchmarks, readStrategyFacts, readWatchConditions,
} from "@/lib/ads/plan/readCampaignStrategy";
import ReportSection from "./ReportSection";
import StrategyFacts from "./StrategyFacts";
import Roadmap from "./Roadmap";
import AnglesTested, { Audience } from "./AnglesTested";
import Benchmarks from "./Benchmarks";
import Monitoring from "./Monitoring";
import PlanEmpty, { PlanLoading } from "./PlanStates";

/**
 * The campaign strategy — what Blot is going to do, in what order, and how it is judged.
 *
 * ## ⚠️ THIS REPLACED A DIAGNOSTIC REPORT
 *
 * The first version led with a profitability verdict, a value chain, a grid of
 * learning-phase dots and a list of things Blot declined to do. The owner's read was
 * "it's horrible... this page is the campaign strategy. It should tell the user what
 * the strategy is, a laid out plan. Not all the nonsense that's on the page right now
 * that Blot ignored and data that's meaningless."
 *
 * They were right, and the mistake was a category error rather than a design one: a
 * critique of a plan is not a plan. What an agency hands over after auditing a brand is
 * a roadmap — budget, goal, phases, audience, angles, benchmarks, and who is watching.
 * Diagnosis belongs in chat, at the moment it changes a decision.
 *
 * ⚠️ NOTHING HERE IS ASPIRATIONAL. Phases come from the campaign's real checkpoints,
 * angles from the cohort actually being built, benchmarks from cited bands, and the
 * watch conditions from the same function the daily cron evaluates.
 */
export default function CampaignPlanView({ plan, creatives = [], product = null, loading = false }) {
  const planData = plan?.plan_data || null;

  const watchConditions = useMemo(() => readWatchConditions(planData), [planData]);

  if (loading) return <PlanLoading />;
  if (!hasStrategy(planData)) return <PlanEmpty />;

  const angles = readAngles(creatives);
  const audience = readAudience(planData, angles);
  const facts = readStrategyFacts(planData, product);
  const benchmarks = readBenchmarks(planData);

  return (
    <article className="max-w-[68ch] pt-6 pb-10 space-y-8">
      {/* ⚠️ 24px, NOT 17px. At 17px the title sat one step above 15px body and the
          document had no obvious first line — you had to read to find out what you
          were looking at. This is the only h1 on the surface and it should settle
          that in a glance. */}
      <header className="pb-1">
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink">
          Campaign strategy
        </h1>
        <p className="mt-2 max-w-[58ch] text-[14px] leading-relaxed text-slate">
          {facts.durationDays
            ? `The ${facts.durationDays} day plan: what runs, in what order, and what it has to hit.`
            : "What runs, in what order, and what it has to hit."}
        </p>
      </header>

      <StrategyFacts planData={planData} product={product} />

      {/* The roadmap is the document. Everything after it supports it, so it gets the
          extra air and the others share one rhythm. */}
      <ReportSection heading="The plan" emphasis>
        <Roadmap planData={planData} />
      </ReportSection>

      {audience?.plain && (
        <ReportSection heading="Who these ads are for">
          <Audience audience={audience} />
        </ReportSection>
      )}

      {angles.length > 0 && (
        <ReportSection
          heading={angles.length === 1 ? "The angle being tested" : "Angles being tested"}
          claim={angles.length === 1
            ? "One argument, run clean. Every other variable is held still so the result means something."
            : `${angles.length} different reasons to buy, running against the same audience on the same budget so the comparison is fair.`}
        >
          <AnglesTested angles={angles} />
        </ReportSection>
      )}

      {(benchmarks.rows.length > 0 || benchmarks.projectedCostLowCents) && (
        <ReportSection
          heading="What good looks like"
          claim="What this campaign should produce, against the published ranges for this category. A number landing outside the range is the signal, not the number itself."
        >
          <Benchmarks planData={planData} />
        </ReportSection>
      )}

      {watchConditions.length > 0 && (
        <ReportSection
          heading="How it gets watched"
          claim="Blot checks this campaign every morning against the conditions below. It does not change anything on its own. When one of these trips, it tells you what it saw and what it would do."
        >
          <Monitoring conditions={watchConditions} />
        </ReportSection>
      )}
    </article>
  );
}
