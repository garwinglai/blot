"use client";

import { readReportFunnel } from "@/lib/ads/report/readReportFunnel";
import ReportSection from "./ReportSection";

/**
 * Where people drop off: every step of the funnel, drawn from the fact sheet the analysis
 * reasoned from.
 *
 * ⚠️ DRAWN, NOT ASKED FOR. The report has had a chart fence and a prompt requesting one for a
 * while, and across the last eight real reads it produced a single chart and almost no tables
 * while these exact numbers sat persisted beside each of them. The house rule settles it:
 * deterministic systems do arithmetic and layout, the model reasons. So this renders the
 * figures and Blot's written read keeps the judgment.
 *
 * ⚠️ A STEP WITH NO BAND SHOWS NO BAND. `readReportFunnel` returns null for both the phrase and
 * the standing when nothing published describes that rate, and an empty cell is the honest
 * answer: a dash invites the reader to think the step is fine.
 */
const PILL = {
  above: "bg-sage/20 text-sage-deep",
  below: "bg-apricot/25 text-apricot-deep",
  within: "bg-slate/10 text-slate",
};

export default function ReportFunnel({ facts }) {
  const read = readReportFunnel(facts);
  if (!read) return null;

  return (
    <ReportSection title="Where people drop off" note="Each step against what it normally does.">
      {/* Its own scroller: a four-column table cannot shrink to a narrow panel, and the page
          body must never scroll sideways. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[380px] border-collapse">
          <thead>
            <tr>
              <Th>Step</Th>
              <Th right>How many</Th>
              <Th right>How often</Th>
              <Th right>Normal is</Th>
            </tr>
          </thead>
          <tbody>
            {read.rows.map((r) => (
              <tr key={r.key} className="border-b border-silver/25 last:border-b-0">
                <td className="py-2 pr-2 text-[12.5px] text-ink">{r.label}</td>
                <td className="py-2 pl-2 text-right text-[12.5px] font-medium tabular-nums text-ink">
                  {r.count == null ? "" : r.count.toLocaleString()}
                </td>
                <td className="py-2 pl-2 text-right text-[12.5px] tabular-nums text-ink">
                  {r.overflow ? (
                    <span className="text-slate">more than came in</span>
                  ) : r.ratePct == null ? (
                    <span className="text-slate">everyone starts here</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      {r.standing && (
                        <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${PILL[r.standing]}`}>
                          {r.standing === "within" ? "normal" : r.standing}
                        </span>
                      )}
                      {formatPct(r.ratePct)}
                    </span>
                  )}
                </td>
                <td className="py-2 pl-2 text-right text-[12px] tabular-nums text-slate">{r.normal || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {read.caution && (
        <p className="mt-3 rounded-md bg-amber/12 px-3 py-2 text-[12.5px] leading-relaxed text-amber-deep">{read.caution}</p>
      )}
      {read.takeaway && <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">{read.takeaway}</p>}
      {read.basisLabel && <p className="mt-2 text-[11px] text-slate">Normal here is an {read.basisLabel}.</p>}
    </ReportSection>
  );
}

/** A rate under 10% keeps a decimal, above it rounds: 2.84% is a real difference, 69.8% is not. */
function formatPct(pct) {
  return `${pct < 10 ? pct.toFixed(2) : Math.round(pct)}%`;
}

function Th({ children, right = false }) {
  return (
    <th
      scope="col"
      className={`border-b border-silver/50 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-slate ${right ? "pl-2 text-right" : "pr-2 text-left"}`}
    >
      {children}
    </th>
  );
}
