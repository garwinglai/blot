"use client";

import FunnelBreakdown from "./FunnelBreakdown";
import ReportAlerts from "./ReportAlerts";
import ReportTrend from "./ReportTrend";
import ReportBreakdown from "./ReportBreakdown";
import { NumbersSkeleton } from "./ReportStates";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-emerald-500" },
  watch: { label: "Worth watching", dot: "bg-amber-400" },
  warning: { label: "Needs attention", dot: "bg-apricot" },
  critical: { label: "Action needed", dot: "bg-red-500" },
  unknown: { label: "Still reading", dot: "bg-slate/40" },
};

const SEVERITY_DOT = { critical: "bg-red-500", warning: "bg-apricot", watch: "bg-amber-400", info: "bg-slate/40" };
const TONE = { good: "text-emerald-600", bad: "text-red-500", flat: "text-slate/50" };

const dollars = (cents) => (cents != null ? `$${(cents / 100).toFixed(2)}` : null);

/**
 * Left column — the analysis as a rates-first read (Variant A): verdict + KPIs
 * with a trend arrow on the metric that matters, then the result trend over
 * time, the conversion path (rates + leak + per-stage sparklines), the per-ad-set
 * breakdown, and finally the findings. Critical/operational issues float to the top.
 */
export default function ReportAnalysis({ health, diagnoses = [], signals, scopedWindow = null, numbersLoading = false, numbersEmpty = false, emptyWindowLabel = null }) {
  // Verdict + findings stay canonical (the persisted all-time analysis). Numbers
  // (KPIs, funnel, trend, breakdown) come from `signals` — the scoped window when
  // the filter is set, otherwise the canonical all-time signals.
  const s = signals || health?.signals || {};
  const verdict = VERDICT[health?.compositeHealth] || VERDICT.unknown;
  const econ = s.break_even || {};
  const funnel = s.funnel || {};
  const trend = econ.result_trend || null;
  // One-line verdict sentence — always from the canonical analysis (not the
  // scoped window), so it matches the status above it.
  const headline = health?.signals?.break_even?.headline || null;

  const isRevenue = econ.revenue !== false;
  const primary = isRevenue ? "roas" : "cpa";
  const arrow = trend?.trend_pct == null ? null : { glyph: trend.trend_pct > 0 ? "▲" : "▼", tone: trend.tone };

  // Result count = the last funnel stage (Leads / Purchases / Installs / ...).
  const resultStage = funnel.stages?.[funnel.stages.length - 1];
  const metrics = [
    isRevenue && econ.roas != null && { key: "roas", label: "Return on ad spend", value: `${Number(econ.roas).toFixed(2)}x` },
    econ.cpa_cents != null && { key: "cpa", label: econ.cost_label || "Cost per result", value: dollars(econ.cpa_cents) },
    !isRevenue && resultStage && { key: "results", label: resultStage.label, value: (resultStage.count || 0).toLocaleString() },
    funnel.cvr != null && econ.result_rate_label && { key: "rate", label: econ.result_rate_label, value: `${(funnel.cvr * 100).toFixed(2)}%` },
  ].filter(Boolean);

  // Operational problems and any critical finding float up as alerts.
  const isAlert = (d) => d.severity === "critical" || d.signal_data?.operational;
  const alerts = diagnoses.filter(isAlert);
  const rest = diagnoses.filter((d) => !isAlert(d));

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${verdict.dot}`} aria-hidden="true" />
        <h2 className="text-[18px] font-semibold text-ink">{verdict.label}</h2>
      </div>
      {headline && <p className="text-[13px] text-slate/70 leading-relaxed mt-1.5">{headline}</p>}
      {isRevenue && econ.margin_known === false && (
        <p className="text-[12px] text-slate/55 mt-1">
          Judged on return on ad spend. Add your margin to grade true profit.
        </p>
      )}

      <ReportAlerts alerts={alerts} />

      {numbersLoading ? (
        <NumbersSkeleton />
      ) : numbersEmpty ? (
        <div className="mt-6 rounded-lg border border-slate/12 bg-slate/[0.03] px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-ink">No delivery in this window</p>
          <p className="text-[12px] text-slate/60 mt-1">
            This campaign had no spend or results in the {emptyWindowLabel ? emptyWindowLabel.toLowerCase() : "selected window"}. Switch to All time to see its full history.
          </p>
        </div>
      ) : (
        <>
          {metrics.length > 0 && (
            <div className="flex flex-wrap gap-x-8 gap-y-2 mt-5">
              {metrics.map((m) => (
                <div key={m.key}>
                  <p className="text-[18px] font-semibold text-ink leading-none">
                    {m.value}
                    {arrow && m.key === primary && <span className={`text-[12px] ml-1 ${TONE[arrow.tone] || TONE.flat}`}>{arrow.glyph}</span>}
                  </p>
                  <p className="text-[11px] text-slate/55 mt-1">{m.label}</p>
                </div>
              ))}
            </div>
          )}

          <ReportTrend trend={trend} />

          <FunnelBreakdown funnel={funnel} />

          <ReportBreakdown ads={s.creative?.ads} econ={econ} />

          {scopedWindow && (
            <p className="text-[11px] text-slate/45 mt-3">
              Numbers shown for {scopedWindow}. The verdict and recommendations are from the all-time analysis.
            </p>
          )}
        </>
      )}

      <div className="mt-8">
        <h3 className="text-[13px] font-semibold text-ink mb-3">What's happening</h3>
        {rest.length === 0 ? (
          <p className="text-[13px] text-slate/55 italic">Nothing notable to flag right now.</p>
        ) : (
          <div className="space-y-4">
            {rest.map((d) => (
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
