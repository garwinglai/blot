"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { hasStrategy, readAngles, readAudience, readStrategyFacts } from "@/lib/ads/plan/readCampaignStrategy";
import { formatDate } from "@/lib/utils/dateFormat";
import ReportSection from "./ReportSection";
import PlanGoal from "./PlanGoal";
import AnglesTested, { audienceNote } from "./AnglesTested";
import ProjectedResults from "./ProjectedResults";
import Gameplan from "./Gameplan";
import Recommendations from "./Recommendations";
import PlanEmpty, { PlanLoading } from "./PlanStates";
import { T_TITLE, T_META } from "./planType";

/**
 * The Campaign Plan: what Blot is going to do with this money.
 *
 * ⚠️ SIX SECTIONS, AND NOTHING ELSE MAY BE ADDED WITHOUT REMOVING ONE. Owner's scope, 2026-09-23:
 * what Blot plans to do, the goal, what it is testing, what it projects, the gameplan, and what
 * to fix. The page had grown a Summary, a benchmark table, a profit-and-loss flow, a phase
 * timeline, a reach bar, a learning note and a prior-knowledge block — nine blocks, each
 * defensible alone, none of which an owner asked a question that needed. Every one of them is
 * gone. This is a plan, not a dossier.
 *
 * ⚠️ THE TYPE SCALE IS IN planType.js AND SECTIONS DO NOT PICK SIZES. Nine blocks written at nine
 * different times had run to five body sizes and four heading sizes, which is what made the page
 * read as noise no matter how good each block was on its own.
 */
export default function CampaignPlanView({ plan, creatives = [], product = null, loading = false }) {
  const { money } = useMoney();
  const planData = plan?.plan_data || null;

  if (loading) return <PlanLoading />;
  if (!hasStrategy(planData)) return <PlanEmpty />;

  const angles = readAngles(creatives);
  const facts = readStrategyFacts(planData, product);
  const meta = headerFacts(planData, facts, money);

  return (
    <article>
      <header>
        <h1 className={T_TITLE}>{facts.productName || "Campaign Plan"}</h1>
        {meta.length > 0 && (
          <p className={`mt-2 tabular-nums ${T_META}`}>
            {meta.map((m, i) => (
              <span key={m}>{i > 0 && <span className="px-1.5 text-silver" aria-hidden="true">·</span>}{m}</span>
            ))}
          </p>
        )}
      </header>

      <PlanGoal planData={planData} angleCount={angles.length} />

      {angles.length > 0 && (
        <ReportSection heading="Angles to test" count={angles.length} note={audienceNote(readAudience(planData, angles))}>
          <AnglesTested angles={angles} />
        </ReportSection>
      )}

      <ReportSection
        heading="Projected results"
        note="What the budget should buy at each step, if it performs the way this category normally does."
      >
        <ProjectedResults planData={planData} />
      </ReportSection>

      <ReportSection heading="Gameplan" note="What Blot is watching for as the numbers come in, and roughly when.">
        <Gameplan planData={planData} />
      </ReportSection>

      <ReportSection heading="Recommendations">
        <Recommendations planData={planData} />
      </ReportSection>
    </article>
  );
}

/**
 * The line under the title: what it brings, what it costs, and how long it runs.
 *
 * ⚠️ DATES ARE USUALLY ABSENT BEFORE LAUNCH AND MUST NOT BE INVENTED. `schedule.start_date` and
 * `end_date` exist in the schema and are set on some plans, but a plan built and not yet pushed
 * carries only `duration_days` — so the line says "starts when you launch" rather than stamping
 * today's date on a campaign nobody has launched. A run with no end date says "ongoing", which
 * is the truth for a campaign whose ad sets carry no end time.
 */
function headerFacts(planData, facts, money) {
  const start = planData?.schedule?.start_date;
  const end = planData?.schedule?.end_date;
  const days = facts.durationDays;

  // ⚠️ THE MONEY READS AS ONE SUM, SO NOTHING SPLITS IT. "$50 a day · starts when you launch ·
  // 30 days · $1,500 total" put the start date in the middle of the arithmetic. Rate, length
  // and total sit together; when it starts comes after them.
  return [
    facts.goal && cap(facts.goal),
    facts.dailyBudgetCents && `${money(facts.dailyBudgetCents)} a day`,
    end ? `ends ${formatDate(end)}` : days ? `${days} days` : "ongoing",
    facts.totalSpendCents && `${money(facts.totalSpendCents)} total`,
    start ? `starts ${formatDate(start)}` : "starts when you launch",
  ].filter(Boolean);
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
