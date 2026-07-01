"use client";

import { Fragment } from "react";
import Sparkline from "./Sparkline";
import { TONE_CLASS } from "./fixtures";

const pct = (r) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;

/**
 * Variant A — "Rates path". Vertical conversion path where the RATE between
 * steps is the hero (counts kept small), each transition carries a benchmark
 * flag and its own trend sparkline, the leak is tinted, and the result metric
 * trend sits up top. Most analytical of the two.
 */
export default function VariantA({ data }) {
  const { kpis, result, funnel, adSets, bottleneck, window } = data;

  return (
    <div>
      {/* Verdict + KPIs */}
      <div className="flex items-center gap-2">
        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
        <h2 className="text-[17px] font-semibold text-ink">On track</h2>
        <span className="text-[11px] text-slate/50 ml-auto">{window}</span>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2 mt-4">
        {kpis.map((k) => (
          <div key={k.label}>
            <p className="text-[18px] font-semibold text-ink leading-none">
              {k.value} <span className={`text-[12px] ${TONE_CLASS[k.tone]}`}>{k.arrow}</span>
            </p>
            <p className="text-[11px] text-slate/55 mt-1">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Result trend over time */}
      <div className="mt-6 flex items-center justify-between rounded-lg bg-slate/[0.04] px-3 py-2.5">
        <div>
          <p className="text-[11px] text-slate/55">{result.label} over time</p>
          <p className={`text-[12px] font-medium ${TONE_CLASS[result.tone]}`}>{result.delta}</p>
        </div>
        <div className="flex items-center gap-2 text-plum">
          <Sparkline data={result.series} target={result.target} fill width={120} height={30} />
          <span className="text-[10px] text-slate/45">{result.targetLabel}</span>
        </div>
      </div>

      {/* Conversion path — rates first */}
      <h3 className="text-[13px] font-semibold text-ink mt-7 mb-2">Conversion path</h3>
      <div>
        {funnel.map((s, i) => (
          <Fragment key={s.key}>
            {i > 0 && <Transition stage={s} leak={s.key === bottleneck} />}
            <div className="flex items-baseline justify-between py-0.5">
              <span className="text-[13px] text-ink">{s.label}</span>
              <span className="text-[12px] text-slate/60 tabular-nums">{s.count.toLocaleString()}</span>
            </div>
          </Fragment>
        ))}
      </div>

      {/* Ad-set breakdown */}
      <h3 className="text-[13px] font-semibold text-ink mt-7 mb-2">By ad set</h3>
      <div className="space-y-2.5">
        {adSets.map((a) => (
          <div key={a.name} className="flex items-center gap-3">
            <span className="text-[12px] text-ink truncate w-36">{a.name}</span>
            <div className="flex-1 h-1.5 rounded-full bg-slate/10 overflow-hidden">
              <div className="h-full rounded-full bg-plum/40" style={{ width: `${a.spendPct}%` }} />
            </div>
            <span className="text-[12px] font-medium text-ink tabular-nums shrink-0">
              {a.metric} <span className={`text-[11px] ${TONE_CLASS[a.tone]}`}>{a.arrow}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Transition({ stage, leak }) {
  return (
    <div className={`flex items-center gap-2 pl-3 py-1 my-0.5 border-l-2 ${leak ? "border-apricot" : "border-slate/15"}`}>
      <span className={`text-[13px] font-semibold tabular-nums ${leak ? "text-apricot" : "text-ink"}`}>{pct(stage.rate)}</span>
      <span className="text-[11px] text-slate/55">{stage.transition}</span>
      <span className={`text-[10px] ${leak ? "text-apricot" : "text-emerald-600"}`}>
        {leak ? `below ${pct(stage.bench)}` : "ok"}
      </span>
      <span className={`ml-auto ${leak ? "text-apricot" : "text-slate/40"}`}>
        <Sparkline data={stage.series} width={56} height={16} />
      </span>
    </div>
  );
}
