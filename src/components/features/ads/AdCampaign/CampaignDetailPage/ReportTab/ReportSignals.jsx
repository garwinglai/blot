"use client";

import { readReportSignals } from "@/lib/ads/report/readReportSignals";

/**
 * Two short lists: what is beating its band and what is missing it.
 *
 * ⚠️ NO TITLE AND NO DIVIDER: IT IS THE FOOT OF THE FUNNEL. It sits straight under the step cards
 * because these are the same numbers judged against normal, and a ruled-off "Against normal"
 * section read as a separate topic (owner, 2026-11-19). The two list labels carry it.
 *
 * ⚠️ WORKING COMES FIRST, AND NOT OUT OF POLITENESS. An owner reading a report is looking for
 * what to change, and a page that opens on problems teaches them the campaign is failing before
 * they reach the half that says which parts are already ahead. The order is the context.
 *
 * ⚠️ NEITHER LIST IS PADDED. A side with nothing on it does not render, because an empty
 * "working well" heading reads as a verdict nobody wrote.
 */
export default function ReportSignals({ facts }) {
  const read = readReportSignals(facts);
  if (!read) return null;

  return (
    <div className="mt-5 grid gap-5 @min-[520px]:grid-cols-2">
      <List title="Working well" rows={read.working} tone="sage" />
      <List title="Needs adjustment" rows={read.needsWork} tone="apricot" />
    </div>
  );
}

const DOT = { sage: "bg-sage", apricot: "bg-apricot" };

function List({ title, rows, tone }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} aria-hidden="true" />
        {title}
      </h3>
      <ul className="mt-2.5 flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key} className="text-[12.5px] leading-relaxed">
            <span className="text-ink">{r.label}</span>{" "}
            <span className="font-semibold tabular-nums text-ink">{r.value}</span>{" "}
            <span className="text-slate">against {r.band}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
