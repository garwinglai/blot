"use client";

import PlanRow from "./PlanRow";

/**
 * What Blot is watching for, and roughly when.
 *
 * ⚠️ IT IS BLOT'S OWN WATCH PLAN, WRITTEN AT BUILD, NOT A HOUSE SCHEDULE. Each stretch and the
 * sentence under it come off `commitment.watch_plan`, so the page says what THIS campaign is
 * watched for rather than a fixed arc every plan would carry identically.
 *
 * ⚠️ NO DAY IS PROMISED. Blot checks every morning; what it cannot promise is what any one check
 * will find, so the stretches read "first week" rather than "day 7". Owner's rule, 2026-09-23.
 *
 * ⚠️ The coloured bullet dots are gone. The stretch IS the label, so it belongs in the label
 * column every other list on this page uses, not beside a decoration.
 */
export default function Gameplan({ planData }) {
  const stretches = readWatchPlan(planData);
  if (!stretches.length) return null;

  return (
    <div>
      {stretches.map((s) => (
        <PlanRow key={s.stretch} label={s.stretch}>{s.watch}</PlanRow>
      ))}
    </div>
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
