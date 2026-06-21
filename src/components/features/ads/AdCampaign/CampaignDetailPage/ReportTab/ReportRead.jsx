"use client";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-emerald-500" },
  watch: { label: "Worth watching", dot: "bg-amber-400" },
  warning: { label: "Needs attention", dot: "bg-apricot" },
  critical: { label: "Action needed", dot: "bg-red-500" },
  unknown: { label: "Still reading", dot: "bg-slate/40" },
};
const TONE = { good: "text-emerald-600", bad: "text-red-500", flat: "text-slate/50" };
const dollars = (cents) => (cents != null ? `$${(cents / 100).toFixed(2)}` : null);

/**
 * The read — the hero of the report. Verdict word + the one-line plain-English
 * summary, then the single number that matters with its direction and one
 * supporting number. Always from the canonical all-time analysis so it matches
 * the recommendations below it (windowed numbers live in the evidence section).
 */
export default function ReportRead({ health }) {
  const s = health?.signals || {};
  const verdict = VERDICT[health?.compositeHealth] || VERDICT.unknown;
  const econ = s.break_even || {};
  const funnel = s.funnel || {};
  const trend = econ.result_trend || null;
  const headline = econ.headline || null;

  const isRevenue = econ.revenue !== false;
  const arrow = trend?.trend_pct == null
    ? null
    : { glyph: trend.trend_pct > 0 ? "▲" : "▼", tone: trend.tone, pct: Math.abs(trend.trend_pct), label: trend.compare_label || "vs earlier" };

  const resultStage = funnel.stages?.[funnel.stages.length - 1];
  const roas = isRevenue && econ.roas != null ? { value: `${Number(econ.roas).toFixed(2)}x`, label: "return on ad spend" } : null;
  const cost = econ.cpa_cents != null ? { value: dollars(econ.cpa_cents), label: (econ.cost_label || "cost per result").toLowerCase() } : null;
  const results = resultStage ? { value: (resultStage.count || 0).toLocaleString(), label: resultStage.label.toLowerCase() } : null;
  const rate = funnel.cvr != null && econ.result_rate_label ? { value: `${(funnel.cvr * 100).toFixed(2)}%`, label: econ.result_rate_label.toLowerCase() } : null;

  // Revenue campaigns lead with return; everything else leads with cost (or raw
  // results when cost isn't known). One supporting number, no more.
  const primary = roas || cost || results;
  const support = roas ? cost : rate;

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${verdict.dot}`} aria-hidden="true" />
        <h2 className="text-[22px] font-semibold text-ink">{verdict.label}</h2>
      </div>
      {headline && <p className="text-[15px] text-slate/75 leading-relaxed mt-2">{headline}</p>}
      {isRevenue && econ.margin_known === false && (
        <p className="text-[12px] text-slate/55 mt-1.5">Judged on return on ad spend. Add your margin to grade true profit.</p>
      )}

      {primary && (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 mt-5">
          <p className="text-[20px] font-semibold text-ink leading-none">
            {primary.value}
            {arrow && <span className={`text-[13px] font-medium ml-1.5 ${TONE[arrow.tone] || TONE.flat}`}>{arrow.glyph} {arrow.pct}%</span>}
            <span className="text-[12px] font-normal text-slate/55 ml-2">{primary.label}</span>
          </p>
          {support && support !== primary && (
            <p className="text-[13px] text-slate/60">
              <span className="font-medium text-ink">{support.value}</span> {support.label}
            </p>
          )}
        </div>
      )}
      {arrow && <p className="text-[11px] text-slate/45 mt-1.5">{arrow.label}</p>}
    </div>
  );
}
