"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import {
  hasStrategy, readAngles, readAudience, readBenchmarks, readRoadmap, readStrategyFacts,
} from "@/lib/ads/plan/readCampaignStrategy";
import ReportSection from "./ReportSection";
import OfferNote from "./OfferNote";
import Roadmap from "./Roadmap";
import PlanChecks from "./PlanChecks";
import AnglesTested, { audienceNote } from "./AnglesTested";
import TestReach from "./TestReach";
import Benchmarks from "./Benchmarks";
import Blockers from "./Blockers";
import LearningNote from "./LearningNote";
import PlanGoal from "./PlanGoal";
import PlanEmpty, { PlanLoading } from "./PlanStates";
import PriorKnowledge from "../PriorKnowledge";
import { usePriorKnowledge } from "@/hooks/usePriorKnowledge";

/**
 * The Campaign Plan: what it is aiming for, what it is testing, what normal looks like, and
 * when each thing becomes knowable. Read, not sold, so every section is a plain name and a
 * table.
 *
 * ⚠️ FOUR QUESTIONS IN THE ORDER AN OWNER ASKS THEM, and the headings are the questions.
 * "Benchmarks" and "Summary" were section names for people who already knew what was in
 * them.
 *
 * ⚠️ THE SUMMARY SECTION IS GONE AND MUST NOT COME BACK. It was a grid of daily budget,
 * planned spend, length and angle count — every one of which is already in the header line
 * one inch above it. Two layers stating the same four facts is how they end up disagreeing,
 * and it pushed the decision (can this campaign make money) below the fold. The goal in
 * plain words leads the header line now; what Meta optimises for moved to the Setup tab,
 * where the settings written to Meta live.
 *
 * ⚠️ Nothing here is aspirational. Angles come from the cohort actually being built,
 * benchmarks from cited bands, and the days from the budget rather than a calendar.
 */
export default function CampaignPlanView({ plan, creatives = [], product = null, loading = false }) {
  const { money } = useMoney();
  const planData = plan?.plan_data || null;

  if (loading) return <PlanLoading />;
  if (!hasStrategy(planData)) return <PlanEmpty />;

  const angles = readAngles(creatives);
  const facts = readStrategyFacts(planData, product);
  const b = readBenchmarks(planData);
  const hasBenchmarks = b.rows.length > 0;
  // ⚠️ Gated like every other section. Both the phase bar and the checks strip are sized
  // from the flight length, so a hand-built draft with no schedule would otherwise get a
  // heading with nothing under it, which reads as a section that failed to load.
  const hasTimeline = !!readRoadmap(planData);

  // The facts a buyer checks before reading anything else, in one line. The goal leads it
  // because it is the only one that says what this campaign is for.
  const meta = [
    facts.goal && cap(facts.productName ? `${facts.goal} for ${facts.productName}` : facts.goal),
    facts.dailyBudgetCents && facts.durationDays
      ? `${money(facts.dailyBudgetCents)} a day for ${facts.durationDays} days`
      : facts.dailyBudgetCents && `${money(facts.dailyBudgetCents)} a day`,
    facts.totalSpendCents && `${money(facts.totalSpendCents)} total`,
    angles.length > 0 && `${angles.length} ad angle${angles.length === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <article>
      <header>
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink">
          {facts.productName || "Campaign Plan"}
        </h1>
        {meta.length > 0 && (
          <p className="mt-1.5 text-[13.5px] tabular-nums text-slate">
            {meta.map((m, i) => (
              <span key={m}>{i > 0 && <span className="px-1.5 text-silver" aria-hidden="true">·</span>}{m}</span>
            ))}
          </p>
        )}
      </header>

      {/* The decision the rest of the page supports, so it comes first. Renders nothing
          without a plan to price, which keeps a hand-built draft clean. */}
      <PlanGoal planData={planData} />

      {angles.length > 0 && (
        <ReportSection heading="What we are testing" count={angles.length} note={audienceNote(readAudience(planData, angles))}>
          <AnglesTested angles={angles} />
          <OfferNote offer={planData.offer} />
          <TestReach planData={planData} />
        </ReportSection>
      )}

      {hasBenchmarks && (
        <ReportSection heading="What we are watching, and what is normal" note="Published ranges for this category, not your account. A number outside its range needs a look.">
          <Benchmarks planData={planData} />
        </ReportSection>
      )}

      {hasTimeline && (
        <ReportSection heading="What we check, and when">
          <Roadmap planData={planData} />
          <PlanChecks planData={planData} />
        </ReportSection>
      )}

      {/* What to fix before it spends, then the one caution that is not a blocker. Both
          belong at the end: everything above is what the campaign IS, and these are what
          the owner has to do about it. */}
      <Blockers planData={planData} />
      <LearningNote planData={planData} />

      <PriorKnowledgeSection planData={planData} />
    </article>
  );
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * What this product's past campaigns already settled.
 *
 * It reads here, next to the plan it shaped, rather than beside the settings form: a buyer
 * weighing whether to trust these numbers wants to know what the last run proved. Renders
 * nothing for a product with no completed campaigns, so a first plan stays clean.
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
