"use client";

import { readPlanBlockers } from "@/lib/ads/plan/readPlanBlockers";
import { T_ROW, T_SUB, T_LABEL } from "./planType";

/**
 * Everything the owner has to act on before this runs, in one list.
 *
 * ⚠️ THE TWO KINDS USED TO BE TWO SECTIONS AND THE OWNER ASKED FOR ONE. A blocker is broken and
 * costs money the moment the campaign spends; an open question is something only the owner knows,
 * which would change the plan rather than repair it. They are still different asks — the label on
 * each row says which — but they are one list, because from where the owner sits they are one
 * pile of things to deal with before launch.
 */
const KIND = {
  fix: { label: "Fix", tone: "bg-amber/15 text-amber-deep" },
  tell: { label: "Tell Blot", tone: "bg-plum/12 text-plum" },
};

export default function Recommendations({ planData }) {
  const read = readPlanBlockers(planData);
  if (!read) return null;

  const rows = [
    ...read.blockers.map((b) => ({ kind: "fix", key: b.problem, said: b.problem, todo: b.fix })),
    ...read.openQuestions.map((q) => ({ kind: "tell", key: q.missing, said: q.changes, todo: q.missing })),
  ];
  if (!rows.length) return null;

  return (
    <ul className="flex flex-col gap-5">
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1.5 @min-[520px]:flex-row @min-[520px]:gap-4">
          <span className={`shrink-0 self-start rounded-full px-2 py-0.5 ${T_LABEL} ${KIND[r.kind].tone} @min-[520px]:w-[5.5rem] @min-[520px]:text-center`}>
            {KIND[r.kind].label}
          </span>
          <div className="min-w-0">
            <p className={`max-w-[70ch] font-medium ${T_ROW}`}>{r.todo}</p>
            <p className={`mt-1 max-w-[70ch] ${T_SUB}`}>{r.said}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
