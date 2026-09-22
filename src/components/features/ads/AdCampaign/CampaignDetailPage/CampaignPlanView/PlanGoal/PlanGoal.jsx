"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import ReportSection from "../ReportSection";
import MoneyFlow from "./MoneyFlow";
import VolumeRange from "./VolumeRange";
import GoalNote from "./GoalNote";

/**
 * What this campaign is aiming for — the section an owner reads before funding it.
 *
 * ⚠️ IT LEADS THE PAGE BECAUSE IT IS THE DECISION. The Summary used to headline "Expected
 * results 9 to 24 leads" on a live plan whose own numbers projected a $969 loss, with the
 * break-even hidden in a note under a table row below the fold. Nothing was missing from
 * the data; the page just never put it where the decision is made.
 *
 * ⚠️ THE HEADING AND THE BODY BOTH CHANGE WITH THE OBJECTIVE. A sales or leads plan is
 * judged on profit. Traffic, awareness and engagement buy no sale, so they are judged on
 * cost and volume and say plainly that profit is unanswerable — see readPlanGoal.
 */
/**
 * ⚠️ NO EM DASHES IN UI COPY (CLAUDE.md, and this page's own test enforces it, which is
 * how the first draft of this section got caught). The objective shape rides in the
 * section's note slot rather than being welded onto the heading with punctuation.
 */
const NOTE = {
  profit: (noun) => `Profit on every ${noun}.`,
  volume: (_, plural) => `How many ${plural} the budget buys, and what each one costs.`,
};

export default function PlanGoal({ planData }) {
  const { money } = useMoney();
  const goal = readPlanGoal(planData);
  if (!goal) return null;

  const { kind, resultNoun, resultNounPlural } = goal;
  const note = (NOTE[kind] || NOTE.profit)(resultNoun, resultNounPlural);
  const headline = kind === "volume" ? volumeHeadline(goal, money) : profitHeadline(goal, money);
  if (!headline) return null;

  return (
    <ReportSection heading="What we are aiming for" note={note}>
      <div className="mt-3 rounded-md bg-card px-5 py-5">
        <p className="max-w-[56ch] text-[17px] font-medium leading-relaxed text-ink">{headline}</p>
        {kind === "volume"
          ? <VolumeRange goal={goal} />
          : <MoneyFlow flow={goal.flow} />}
        <GoalNote goal={goal} />
      </div>
    </ReportSection>
  );
}

/**
 * Two sentences, and which one you get is the verdict. ⚠️ NO JARGON AND NO SHORTHAND:
 * "2.7x over break-even" means nothing to someone who has not met the term, while the
 * loss per result, in money, needs no glossary.
 */
function profitHeadline(g, money) {
  const { breakEvenCents, goalCostCents, perResultNetCents, resultNoun } = g;
  if (!breakEvenCents || !goalCostCents) {
    return goalCostCents
      ? `We are aiming to pay ${money(goalCostCents)} for a ${resultNoun}. You have not told us what one is worth, so we cannot say yet whether that makes money.`
      : null;
  }
  if (perResultNetCents > 0) {
    return `A ${resultNoun} can cost you up to ${money(breakEvenCents)} before you stop making money. We are aiming to pay ${money(goalCostCents)}, leaving ${money(perResultNetCents)} profit each time.`;
  }
  return `A ${resultNoun} earns you ${money(breakEvenCents)}. We are planning to pay ${money(goalCostCents)} for one. That is a loss of ${money(Math.abs(perResultNetCents))} every time.`;
}

function volumeHeadline(g, money) {
  const { costRange, spendCents, volume, resultNounPlural, resultNoun } = g;
  if (!costRange.lowCents || !costRange.highCents || !spendCents) return null;
  return `A ${resultNoun} normally costs ${money(costRange.lowCents)} to ${money(costRange.highCents)}. Your ${money(spendCents)} buys somewhere between ${volume.fewest} and ${volume.most} ${resultNounPlural}.`;
}
