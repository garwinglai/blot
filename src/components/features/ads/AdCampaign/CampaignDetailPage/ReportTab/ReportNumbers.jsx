"use client";

import { useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import FunnelBreakdown from "./FunnelBreakdown";
import ReportTrend from "./ReportTrend";
import ReportBreakdown from "./ReportBreakdown";
import BenchmarkCompare from "./BenchmarkCompare";
import { NumbersSkeleton } from "./ReportStates";
import { WINDOWS } from "./reportWindows";

const dollars = (cents) => (cents != null ? `$${(cents / 100).toFixed(2)}` : null);

/**
 * Layer 3 — the proof, collapsed by default. The full metric set, the result
 * trend, the conversion path, and who's carrying the spend. These honor the
 * window filter; the read above stays canonical all-time.
 */
export default function ReportNumbers({ signals, timeWindow, onWindowChange, scopedWindow = null, numbersLoading = false, numbersEmpty = false, emptyWindowLabel = null }) {
  const [open, setOpen] = useState(false);
  const s = signals || {};
  const econ = s.break_even || {};
  const funnel = s.funnel || {};
  const trend = econ.result_trend || null;
  const isRevenue = econ.revenue !== false;
  const resultStage = funnel.stages?.[funnel.stages.length - 1];

  const metrics = [
    isRevenue && econ.roas != null && { key: "roas", label: "Return on ad spend", value: `${Number(econ.roas).toFixed(2)}x` },
    econ.cpa_cents != null && { key: "cpa", label: econ.cost_label || "Cost per result", value: dollars(econ.cpa_cents) },
    !isRevenue && resultStage && { key: "results", label: resultStage.label, value: (resultStage.count || 0).toLocaleString() },
    funnel.cvr != null && econ.result_rate_label && { key: "rate", label: econ.result_rate_label, value: `${(funnel.cvr * 100).toFixed(2)}%` },
  ].filter(Boolean);

  return (
    <div className="border-t border-slate/10 pt-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate hover:text-ink transition-colors"
        >
          <ChevronRightIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
          {open ? "Hide the numbers" : "Show the numbers"}
        </button>
        {open && onWindowChange && (
          <select
            value={timeWindow}
            onChange={(e) => onWindowChange(e.target.value)}
            className="bg-paper border border-slate/20 rounded-md px-2 py-1 text-[12px] text-ink/80 focus:outline-none focus:border-plum/50"
            aria-label="Time window"
          >
            {WINDOWS.map((w) => (
              <option key={w.value} value={w.value}>{w.label}</option>
            ))}
          </select>
        )}
      </div>

      {open && (
        <div className="mt-6">
          {numbersLoading ? (
            <NumbersSkeleton />
          ) : numbersEmpty ? (
            <div className="rounded-lg border border-slate/12 bg-slate/[0.03] px-4 py-8 text-center">
              <p className="text-[13px] font-medium text-ink">No delivery in this window</p>
              <p className="text-[12px] text-slate mt-1">
                This campaign had no spend or results in the {emptyWindowLabel ? emptyWindowLabel.toLowerCase() : "selected window"}. Switch to All time to see its full history.
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {metrics.length > 0 && (
                <div className="flex flex-wrap gap-x-10 gap-y-3">
                  {metrics.map((m) => (
                    <div key={m.key}>
                      <p className="text-[19px] font-semibold text-ink leading-none tracking-tight">{m.value}</p>
                      <p className="text-[11px] text-slate mt-1.5">{m.label}</p>
                    </div>
                  ))}
                </div>
              )}
              <ReportTrend trend={trend} />
              <BenchmarkCompare comparison={s.benchmark?.comparison} />
              <FunnelBreakdown funnel={funnel} />
              <ReportBreakdown ads={s.creative?.ads} econ={econ} />
              {scopedWindow && (
                <p className="text-[11px] text-slate">
                  Numbers shown for {scopedWindow}. The read and recommendations are from the all-time analysis.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
