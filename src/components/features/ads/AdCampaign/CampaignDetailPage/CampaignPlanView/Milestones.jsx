"use client";

import { readPlanMilestones } from "@/lib/ads/plan/readPlanMilestones";
import PlanTable, { CELL, MUTED } from "./PlanTable";

/**
 * When you will know each thing, and what it takes to know it.
 *
 * ⚠️ THE MIDDLE COLUMN IS THE FIXED ONE. "10 leads" and "25 per angle" are true whatever
 * anyone spends; the day is worked out from this budget and moves when it moves. That
 * ordering is the point — the calendar this replaced knew only the campaign's length, so
 * every 30-day plan promised a decision on day 14 whatever the data would support.
 *
 * ⚠️ A ROW PAST THE WINDOW STAYS, MARKED. It is the most useful line on a thin plan, and
 * hiding it is what let the page promise a call it could not make.
 */
export default function Milestones({ planData }) {
  const m = readPlanMilestones(planData);
  if (!m?.rows?.length) return null;
  const lever = m.rows.find((r) => r.lever)?.lever;
  const levered = m.rows.find((r) => r.lever);

  return (
    <>
      <PlanTable
        head={[
          { label: "What you'll know" },
          { label: "Takes", className: "w-[9rem]" },
          { label: "At this budget", className: "w-[11rem] text-right" },
        ]}
        minWidth="30rem"
      >
        {m.rows.map((r) => (
          <tr key={r.key}>
            <td className={`${CELL} font-medium`}>{r.learn}</td>
            <td className={`${CELL} ${MUTED} whitespace-nowrap`}>{r.takes}</td>
            <td className={`${CELL} whitespace-nowrap text-right tabular-nums`}>
              {r.state === "past_window" ? (
                <span className="text-amber-deep">about day {r.day}, past this run</span>
              ) : (
                <span className="text-ink">about day {r.day}</span>
              )}
            </td>
          </tr>
        ))}
      </PlanTable>
      <p className="mt-3 max-w-[68ch] text-[12.5px] leading-relaxed text-slate">
        Days are worked out from this budget and the cost we are aiming for, so they move if either
        does. Results decide when a call happens, not the date.
        {lever
          ? ` Comparing ${lever.sides} ${levered.side}s instead of ${levered.sides} splits the same budget fewer ways and reaches a winner in about ${lever.daysToCall} days.`
          : ""}
      </p>
    </>
  );
}
