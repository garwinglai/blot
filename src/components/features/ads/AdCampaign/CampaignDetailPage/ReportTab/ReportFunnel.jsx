"use client";

import { readReportFunnel } from "@/lib/ads/report/readReportFunnel";
import ReportSection from "./ReportSection";
import FunnelStep from "./FunnelStep";

/**
 * Where people drop off: each step of the funnel as a card, left to right, drawn from the fact
 * sheet the analysis reasoned from. Deterministic code draws the numbers, Blot's read keeps the
 * judgment.
 *
 * ⚠️ IT WAS A FOUR-COLUMN TABLE, and the eye had to cross the row to pair a rate with its band.
 * Each step is now a card (FunnelStep): how many, how often against normal, and what each one
 * cost. Blot's Funnel line above cites these numbers, so every one it can cite is here.
 *
 * ⚠️ A STEP WITH NO BAND SHOWS NO BAND. `readReportFunnel` returns null for both the phrase and
 * the standing when nothing published describes that rate, and an empty line is the honest
 * answer: a dash invites the reader to think the step is fine.
 */
export default function ReportFunnel({ facts, line = null }) {
  const read = readReportFunnel(facts);
  if (!read) return null;

  return (
    <ReportSection title="Where people drop off" note="Each step against what it normally does." read={line}>
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
        {read.rows.map((r) => <FunnelStep key={r.key} r={r} />)}
      </ol>
      {read.caution && (
        <p className="mt-3 rounded-lg bg-amber/12 px-3 py-2 text-[12.5px] leading-relaxed text-amber-deep">{read.caution}</p>
      )}
      {read.takeaway && <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">{read.takeaway}</p>}
      {read.basisLabel && <p className="mt-2 text-[11px] text-slate">Normal here is an {read.basisLabel}.</p>}
    </ReportSection>
  );
}
