"use client";

import { useMoney } from "@/contexts/CurrencyContext";

/**
 * Where the money goes and what comes back, as bars on one scale.
 *
 * ⚠️ IT IS A CHART BECAUSE THE ROWS ARE BEING COMPARED. Four money figures in a sentence
 * make the reader do the subtraction; four bars have already done it, and the profit row
 * being a stub next to the spend row is the whole finding. Owner's rule 2026-09-22: a
 * number being compared to another number belongs in a chart, prose is for the call.
 */
const TONE = {
  neutral: "bg-slate",
  muted: "bg-silver",
  accent: "bg-plum",
  soft: "bg-grape",
  good: "bg-sage-deep",
  bad: "bg-apricot-deep",
};

export default function MoneyFlow({ flow }) {
  const { money } = useMoney();
  if (!flow?.length) return null;

  return (
    <dl className="mt-4 flex flex-col gap-2">
      {flow.map((row) => (
        <div
          key={row.key}
          className={`grid grid-cols-[minmax(7rem,11rem)_1fr_minmax(4.5rem,7rem)] items-center gap-3 ${
            row.key === "net" ? "mt-1 border-t border-silver/50 pt-3" : ""
          }`}
        >
          <dt className={`text-[13px] leading-snug ${row.key === "net" ? "font-semibold text-ink" : "text-slate"}`}>
            {row.label}
          </dt>
          {/* The track is the row's own cell, so a bar never implies a scale it isn't on. */}
          <div className="h-5 w-full">
            {row.share != null && (
              <div
                className={`h-full rounded-[3px] ${TONE[row.tone] || TONE.neutral}`}
                style={{ width: `${Math.max(row.share * 100, 1.5)}%` }}
              />
            )}
          </div>
          <dd
            className={`text-right tabular-nums ${
              row.key === "net"
                ? `text-[16px] font-bold ${row.negative ? "text-apricot-deep" : "text-sage-deep"}`
                : "text-[14px] font-semibold text-ink"
            }`}
          >
            {row.valueCents != null
              ? `${row.negative ? "−" : ""}${money(row.valueCents)}`
              : `${row.count} ${row.count === 1 ? row.noun : `${row.noun}s`}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
