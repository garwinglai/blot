"use client";

import { Fragment } from "react";
import Sparkline from "./Sparkline";
import Tooltip from "@/components/ui/Tooltip";

const pct = (r) => `${(r * 100).toFixed(2)}%`;

/**
 * Conversion path — the funnel as RATES, not volume. Each step shows the share
 * that made it from the prior step and, where we have a benchmark we can stand
 * behind, how it compares (▲ above / ▼ below) with the source on hover: the
 * click rate vs a sourced industry benchmark, the rest vs the account's own
 * average. Steps with no trustworthy benchmark show the rate alone. The leak
 * (bottleneck) is tinted so the eye lands on where the money is leaving.
 */
export default function FunnelBreakdown({ funnel }) {
  const stages = funnel?.stages || [];
  if (!stages.length) return null;
  const meta = funnel?.band_meta || {};
  const leakStage = funnel?.bottleneck?.stage || null;

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate mb-3">Conversion path</p>
      <div>
        {stages.map((s, i) => (
          <Fragment key={s.key}>
            {i > 0 && s.rate != null && (
              <Transition stage={s} prior={stages[i - 1]} band={meta[s.rateKey]} leak={s.key === leakStage} />
            )}
            <div className="flex items-baseline justify-between py-0.5">
              <span className="text-[13px] text-ink font-medium">{s.label}</span>
              <span className="text-[12px] text-ink/70 tabular-nums">{(s.count || 0).toLocaleString()}</span>
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function Transition({ stage, prior, band, leak }) {
  const above = band ? stage.rate >= band.value : null;
  const tip = band
    ? `${band.basis === "industry" ? "vs industry average" : "vs your average"}${band.source ? ` · ${band.source}` : ""}${band.confidence ? ` · ${band.confidence} confidence` : ""}`
    : null;

  return (
    <div className={`flex items-center gap-2 pl-3 py-1 my-0.5 border-l-2 ${leak ? "border-apricot" : "border-slate/15"}`}>
      <span className={`text-[13px] font-semibold tabular-nums ${leak ? "text-apricot" : "text-ink"}`}>{pct(stage.rate)}</span>
      <span className="text-[11px] text-slate">of {prior.label.toLowerCase()}</span>
      {band && (
        <Tooltip label={tip} className="cursor-default">
          <span className={`text-[10px] ${above ? "text-emerald-600" : "text-apricot"}`}>
            {above ? "▲" : "▼"} vs {pct(band.value)}
          </span>
        </Tooltip>
      )}
      <span className={`ml-auto ${leak ? "text-apricot" : "text-slate/40"}`}>
        <Sparkline data={stage.series} width={56} height={16} />
      </span>
    </div>
  );
}
