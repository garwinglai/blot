"use client";

import { T_ROW, T_SUB } from "./planType";

/**
 * What Blot is watching for, and roughly when.
 *
 * ⚠️ IT IS BLOT'S OWN WATCH PLAN, WRITTEN AT BUILD, NOT A HOUSE SCHEDULE. Each stretch and the
 * sentence under it come off `commitment.watch_plan`, so the page says what THIS campaign is
 * being watched for rather than a fixed Day 1 / Day 7 / Day 14 arc that every plan would carry
 * identically.
 *
 * ⚠️ NO DAY IS PROMISED. Blot checks every morning; what it cannot promise is what any one check
 * will find, so the stretches read "first week" rather than "day 7" and nothing here commits to
 * an action on a date. Owner's rule, 2026-09-23.
 */
export default function Gameplan({ planData }) {
  const stretches = readWatchPlan(planData);
  if (!stretches.length) return null;

  return (
    <ol className="flex flex-col gap-4">
      {stretches.map((s, i) => (
        <li key={s.stretch || i} className="flex gap-3.5">
          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-plum" />
          <div className="min-w-0">
            <p className={`font-semibold ${T_ROW}`}>{s.stretch}</p>
            <p className={`mt-0.5 max-w-[70ch] ${T_SUB}`}>{s.watch}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Pure: the stretches that carry both a name and something to watch for. */
function readWatchPlan(planData) {
  const rows = Array.isArray(planData?.commitment?.watch_plan) ? planData.commitment.watch_plan : [];
  return rows
    .map((r) => ({ stretch: str(r?.stretch), watch: str(r?.watch) }))
    .filter((r) => r.stretch && r.watch);
}

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
