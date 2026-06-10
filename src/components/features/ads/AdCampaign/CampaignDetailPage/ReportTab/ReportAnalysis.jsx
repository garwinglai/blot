"use client";

import FunnelBreakdown from "./FunnelBreakdown";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-emerald-500" },
  watch: { label: "Worth watching", dot: "bg-amber-400" },
  warning: { label: "Needs attention", dot: "bg-apricot" },
  critical: { label: "Action needed", dot: "bg-red-500" },
  unknown: { label: "Still reading", dot: "bg-slate/40" },
};

const SEVERITY_DOT = { critical: "bg-red-500", warning: "bg-apricot", watch: "bg-amber-400", info: "bg-slate/40" };

const dollars = (cents) => (cents != null ? `$${(cents / 100).toFixed(0)}` : null);

/**
 * Left column — the analysis, kept plain and scannable: verdict, the few
 * metrics that matter (with dollar context), the funnel, then the findings.
 */
export default function ReportAnalysis({ health, diagnoses = [] }) {
  // useCampaignHealth / the health API return a transformed shape:
  // { compositeHealth, signals: { break_even, funnel, ... } } — not raw columns.
  const verdict = VERDICT[health?.compositeHealth] || VERDICT.unknown;
  const econ = health?.signals?.break_even || {};
  const funnel = health?.signals?.funnel || {};

  const metrics = [
    econ.roas != null && { label: "Return on ad spend", value: `${Number(econ.roas).toFixed(2)}x` },
    econ.cpa_cents != null && { label: "Cost per purchase", value: dollars(econ.cpa_cents) },
    funnel.cvr != null && { label: "Buy rate", value: `${(funnel.cvr * 100).toFixed(1)}%` },
  ].filter(Boolean);

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${verdict.dot}`} aria-hidden="true" />
        <h2 className="text-[18px] font-semibold text-ink">{verdict.label}</h2>
      </div>
      {econ.margin_known === false && (
        <p className="text-[12px] text-slate/55 mt-1">
          Judged on return on ad spend. Add your margin to grade true profit.
        </p>
      )}

      {metrics.length > 0 && (
        <div className="flex flex-wrap gap-x-8 gap-y-2 mt-5">
          {metrics.map((m) => (
            <div key={m.label}>
              <p className="text-[18px] font-semibold text-ink leading-none">{m.value}</p>
              <p className="text-[11px] text-slate/55 mt-1">{m.label}</p>
            </div>
          ))}
        </div>
      )}

      <FunnelBreakdown funnel={funnel} />

      <div className="mt-8">
        <h3 className="text-[13px] font-semibold text-ink mb-3">What's happening</h3>
        {diagnoses.length === 0 ? (
          <p className="text-[13px] text-slate/55 italic">Nothing notable to flag right now.</p>
        ) : (
          <div className="space-y-4">
            {diagnoses.map((d) => (
              <div key={d.id} className="flex gap-2.5">
                <span className={`inline-block w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${SEVERITY_DOT[d.severity] || "bg-slate/40"}`} aria-hidden="true" />
                <div>
                  <p className="text-[13px] font-medium text-ink">{d.title}</p>
                  {d.description && <p className="text-[12px] text-slate/70 leading-relaxed mt-0.5">{d.description}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
