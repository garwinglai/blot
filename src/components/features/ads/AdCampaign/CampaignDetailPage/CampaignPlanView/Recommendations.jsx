"use client";

import { readPlanBlockers } from "@/lib/ads/plan/readPlanBlockers";
import PlanRow from "./PlanRow";
import { T_SUB } from "./planType";

/**
 * Everything the owner has to act on before this runs, in one list.
 *
 * ⚠️ THE TWO KINDS USED TO BE TWO SECTIONS AND THE OWNER ASKED FOR ONE. A blocker is broken and
 * costs money the moment the campaign spends; an open question is something only the owner
 * knows, which would change the plan rather than repair it. They are still different asks, and
 * the label says which, but they are one list because from where the owner sits they are one
 * pile of things to deal with before launch.
 *
 * ⚠️ THE LABELS ARE NOT BADGES. They were filled pills in two colours, which made a list of five
 * things look like five states needing decoding. They sit in the same label column as every
 * other list here, and the ask reads at body weight rather than bold: five bolded titles in a
 * column is not emphasis.
 */
export default function Recommendations({ planData }) {
  const read = readPlanBlockers(planData);
  if (!read) return null;

  const rows = [
    ...read.blockers.map((b) => ({ label: "Fix", key: b.problem, todo: b.fix, why: b.problem })),
    ...read.openQuestions.map((q) => ({ label: "Tell Blot", key: q.missing, todo: q.missing, why: q.changes })),
  ];
  if (!rows.length) return null;

  return (
    <div>
      {rows.map((r) => (
        <PlanRow key={r.key} label={r.label}>
          <p className="max-w-[68ch]">{r.todo}</p>
          <p className={`mt-1 max-w-[68ch] ${T_SUB}`}>{r.why}</p>
        </PlanRow>
      ))}
    </div>
  );
}
