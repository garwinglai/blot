"use client";

import Sparkline from "./Sparkline";

const TONE = { good: "text-emerald-600", bad: "text-red-500", flat: "text-slate/50" };

/**
 * Result trend — the one metric that matters, over time. ROAS for revenue
 * campaigns, cost per result otherwise, with a dashed reference line for the
 * target (break-even ROAS or target cost). Answers "which way is it trending"
 * at a glance. Hidden until there are enough days to draw a line.
 */
export default function ReportTrend({ trend }) {
  const series = trend?.series || [];
  if (series.length < 2) return null;

  const arrow = trend.trend_pct == null ? "" : trend.trend_pct > 0 ? "▲" : trend.trend_pct < 0 ? "▼" : "";
  const delta = trend.trend_pct == null ? null : `${arrow} ${Math.abs(trend.trend_pct)}% ${trend.compare_label || "vs earlier"}`;
  const targetLabel = trend.target == null
    ? null
    : trend.revenue
      ? `break-even ${Number(trend.target).toFixed(2)}x`
      : `target $${Number(trend.target).toFixed(2)}`;

  return (
    <div className="mt-6 flex items-center justify-between rounded-lg bg-slate/[0.04] px-3 py-2.5">
      <div>
        <p className="text-[11px] text-slate/55">{trend.label} over time</p>
        {delta && <p className={`text-[12px] font-medium ${TONE[trend.tone] || TONE.flat}`}>{delta}</p>}
      </div>
      <div className="flex items-center gap-2 text-plum">
        <Sparkline data={series} target={trend.target} fill width={120} height={30} />
        {targetLabel && <span className="text-[10px] text-slate/45">{targetLabel}</span>}
      </div>
    </div>
  );
}
