"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readBenchmarks } from "@/lib/ads/plan/readCampaignStrategy";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import PlanTable, { CELL, MUTED } from "./PlanTable";
import { formatRange } from "./formatRange";

/**
 * What the industry pays, and which way we want each number to move.
 *
 * ⚠️ BLOT'S OWN PROJECTION IS NOT A ROW HERE. It used to lead the table as "Cost per lead,
 * Blot projects this", sitting under a header that said these were published ranges, which
 * made one number look like five sources agreed with it. What we plan to pay is the
 * headline of the goal section above; this table answers a different question.
 *
 * ⚠️ THE DECIDING MEASURE MOVES TO THE BOTTOM. `readBenchmarks` returns it first, because
 * the reader's job is to say which measure the campaign is judged on. Read top to bottom
 * though, a table walks the funnel and lands on the verdict, so the presentation puts it
 * last and gives it the goal figure rather than a direction. Same rows, same order of
 * importance, better reading order.
 */
export default function Benchmarks({ planData }) {
  const { money } = useMoney();
  const b = readBenchmarks(planData);
  if (!b.rows.length) return null;

  const goal = readPlanGoal(planData);
  const [deciding, ...rest] = b.rows;
  const rows = [...rest, deciding];

  return (
    <PlanTable
      head={[
        { label: "Measure" },
        { label: "Typical for your category", className: "w-[11rem] text-right" },
        { label: "We want", className: "w-[8rem] text-right" },
      ]}
      minWidth="30rem"
    >
      {rows.map((r) => {
        const isDeciding = r.key === deciding.key;
        return (
          <tr key={r.key} className={isDeciding ? "!border-t !border-silver/70" : ""}>
            <td className={CELL}>
              <p className={isDeciding ? "font-semibold" : ""}>{r.label}</p>
              <p className={`mt-0.5 max-w-[44ch] text-[12px] leading-relaxed ${MUTED}`}>
                {subLabel(r, isDeciding)}
              </p>
            </td>
            <td className={`${CELL} whitespace-nowrap text-right tabular-nums`}>
              {formatRange(r.low, r.high, r.unit)}
            </td>
            <td className={`${CELL} whitespace-nowrap text-right`}>
              {isDeciding && goalFigure(r, goal, money)
                ? <span className="font-semibold tabular-nums text-sage-deep">{goalFigure(r, goal, money)}</span>
                : <span className={MUTED}>{r.better ? cap(r.better) : ""}</span>}
            </td>
          </tr>
        );
      })}
    </PlanTable>
  );
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Where the range came from, and what it needs from the owner to ever be measured. */
function subLabel(r, isDeciding) {
  const parts = [];
  if (r.sourceCount > 0) parts.push(`${r.sourceCount} source${r.sourceCount === 1 ? "" : "s"}`);
  // ⚠️ A measure Meta cannot report without a working pixel is worth flagging ON the row.
  // Half these numbers stay blank forever on an account whose pixel never fired, and the
  // owner should learn that here rather than from an empty report in two weeks.
  if (r.needsPixel) parts.push("needs your pixel");
  if (isDeciding) parts.push("this is the one that decides it");
  return parts.join(" · ");
}

/**
 * The deciding row gets the figure we are actually aiming for, in its own unit. Only when
 * the plan carries one and the units line up: a money goal against a money row, a ratio
 * against a ratio. Anything else falls back to the direction, because a cost printed in a
 * percentage column is worse than no number.
 */
function goalFigure(row, goal, money) {
  if (!goal || goal.kind !== "profit") return null;
  if (row.unit === "cents" || row.unit === "currency") {
    return goal.goalCostCents ? money(goal.goalCostCents) : null;
  }
  if (row.unit === "ratio" || row.unit === "x") {
    return goal.targetRoas ? `${goal.targetRoas.toFixed(2)}x` : null;
  }
  return null;
}
