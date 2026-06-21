"use client";

import Sparkline from "./Sparkline";
import { TONE_CLASS } from "./fixtures";

const pct = (r) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;

/**
 * Variant B — "Compact dashboard". KPI tiles with mini trends on top, then a
 * two-up: the funnel as volume bars (counts + rate + per-stage trend) on the
 * left, the result-metric trend chart on the right. Ad-set breakdown below.
 * Denser and more scannable; counts stay prominent.
 */
export default function VariantB({ data }) {
  const { kpis, result, funnel, adSets, bottleneck, window } = data;
  const maxCount = Math.max(...funnel.map((s) => s.count));

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
        <h2 className="text-[17px] font-semibold text-ink">On track</h2>
        <span className="text-[11px] text-slate/50 ml-auto">{window}</span>
      </div>

      {/* KPI tiles with mini trend */}
      <div className="grid grid-cols-3 gap-2">
        {kpis.map((k, i) => (
          <div key={k.label} className="rounded-lg border border-slate/10 px-3 py-2.5">
            <p className="text-[16px] font-semibold text-ink leading-none">
              {k.value} <span className={`text-[11px] ${TONE_CLASS[k.tone]}`}>{k.arrow}</span>
            </p>
            <p className="text-[10px] text-slate/55 mt-1 mb-1.5">{k.label}</p>
            <span className={i === 0 ? "text-plum" : "text-slate/30"}>
              <Sparkline data={result.series} width={70} height={16} />
            </span>
          </div>
        ))}
      </div>

      {/* Two-up: funnel bars + result trend */}
      <div className="grid grid-cols-[1.3fr_1fr] gap-4 mt-5">
        <div>
          <h3 className="text-[12px] font-semibold text-ink mb-2">The funnel</h3>
          <div className="space-y-1.5">
            {funnel.map((s) => {
              const leak = s.key === bottleneck;
              const w = Math.max(8, Math.round((s.count / maxCount) * 100));
              return (
                <div key={s.key}>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] text-slate/70">{s.label}</span>
                    <span className="text-[11px] text-ink tabular-nums">{s.count.toLocaleString()}</span>
                  </div>
                  <div className="h-3 rounded bg-slate/5 overflow-hidden mt-0.5">
                    <div className={`h-full rounded ${leak ? "bg-apricot/40" : "bg-plum/20"}`} style={{ width: `${w}%` }} />
                  </div>
                  {s.rate != null && (
                    <p className={`text-[10px] mt-0.5 ${leak ? "text-apricot" : "text-slate/45"}`}>
                      {pct(s.rate)} {s.transition}{leak ? ` · below ${pct(s.bench)}` : ""}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-[12px] font-semibold text-ink mb-2">{result.label}</h3>
          <div className="text-plum">
            <Sparkline data={result.series} target={result.target} fill width={180} height={70} />
          </div>
          <p className="text-[18px] font-semibold text-ink mt-1">{result.value}</p>
          <p className={`text-[11px] ${TONE_CLASS[result.tone]}`}>{result.delta}</p>
          <p className="text-[10px] text-slate/45">{result.targetLabel}</p>
        </div>
      </div>

      {/* Ad-set breakdown */}
      <h3 className="text-[12px] font-semibold text-ink mt-6 mb-2">By ad set</h3>
      <div className="space-y-1">
        {adSets.map((a) => (
          <div key={a.name} className="flex items-center gap-3 py-1">
            <span className="text-[12px] text-ink truncate w-32">{a.name}</span>
            <div className="flex-1 h-1.5 rounded-full bg-slate/10 overflow-hidden">
              <div className="h-full rounded-full bg-plum/40" style={{ width: `${a.spendPct}%` }} />
            </div>
            <span className="text-[10px] text-slate/45 w-10 text-right tabular-nums">{a.spendPct}%</span>
            <span className="text-[12px] font-medium text-ink tabular-nums shrink-0 w-24 text-right">
              {a.metric} <span className={`text-[10px] ${TONE_CLASS[a.tone]}`}>{a.arrow}</span>
            </span>
            <span className="text-[10px] text-slate/50 w-16 text-right">{a.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
