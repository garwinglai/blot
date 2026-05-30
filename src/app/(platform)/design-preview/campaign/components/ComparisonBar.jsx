"use client";

import { fmtCurrency, fmtPct } from "./format";

export default function ComparisonBar({ campaign, variant = "inline" }) {
  if (variant === "none") return null;
  if (!campaign.benchmarks) return null;

  const i = campaign.insights;
  const benchKey = campaign.objective === "Lead Generation" ? "cplCents" : campaign.objective === "Conversions" ? "cpaCents" : "ctrPct";
  const bench = campaign.benchmarks[benchKey];
  if (!bench) return null;

  const actual = benchKey === "ctrPct" ? i.ctrPct : (i.cplCents || i.cpaCents);
  const inverted = benchKey !== "ctrPct"; // lower is better for cost; higher is better for CTR
  const fmt = benchKey === "ctrPct" ? fmtPct : fmtCurrency;

  if (variant === "fullwidth") return <FullWidth bench={bench} actual={actual} fmt={fmt} inverted={inverted} campaign={campaign} />;
  return <Inline bench={bench} actual={actual} fmt={fmt} inverted={inverted} campaign={campaign} />;
}

function rangePct(value, low, high) {
  const v = Math.max(low * 0.6, Math.min(high * 1.4, value));
  return ((v - low * 0.6) / (high * 1.4 - low * 0.6)) * 100;
}

function Inline({ bench, actual, fmt, inverted, campaign }) {
  const youPct = rangePct(actual, bench.low, bench.high);
  const lowPct = rangePct(bench.low, bench.low, bench.high);
  const highPct = rangePct(bench.high, bench.low, bench.high);
  const youColor = inverted
    ? actual <= bench.mid ? "bg-emerald-500" : actual <= bench.high ? "bg-amber-500" : "bg-red-500"
    : actual >= bench.mid ? "bg-emerald-500" : actual >= bench.low ? "bg-amber-500" : "bg-red-500";

  return (
    <div className="space-y-2 max-w-md">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate/70 uppercase tracking-wide">vs {campaign.benchmarks.source} benchmark</span>
        <span className="text-slate/60">{fmt(bench.low)} – {fmt(bench.high)}</span>
      </div>
      <div className="relative h-1.5 bg-slate/10 rounded-full">
        <div
          className="absolute top-0 h-full bg-slate/15 rounded-full"
          style={{ left: `${lowPct}%`, width: `${highPct - lowPct}%` }}
        />
        <div
          className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 ${youColor} rounded-full ring-2 ring-cream`}
          style={{ left: `calc(${youPct}% - 5px)` }}
          title={`You: ${fmt(actual)}`}
        />
      </div>
    </div>
  );
}

function FullWidth({ bench, actual, fmt, inverted, campaign }) {
  const youPct = rangePct(actual, bench.low, bench.high);
  const lowPct = rangePct(bench.low, bench.low, bench.high);
  const highPct = rangePct(bench.high, bench.low, bench.high);
  const youColor = inverted
    ? actual <= bench.mid ? "bg-emerald-500" : actual <= bench.high ? "bg-amber-500" : "bg-red-500"
    : actual >= bench.mid ? "bg-emerald-500" : actual >= bench.low ? "bg-amber-500" : "bg-red-500";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate uppercase tracking-wide font-medium">
          You vs {campaign.benchmarks.source} ({campaign.benchmarks.confidence} confidence)
        </span>
        <span className="text-slate/70">{fmt(bench.low)} – {fmt(bench.mid)} – {fmt(bench.high)}</span>
      </div>
      <div className="relative h-2 bg-slate/10 rounded-full">
        <div
          className="absolute top-0 h-full bg-slate/20 rounded-full"
          style={{ left: `${lowPct}%`, width: `${highPct - lowPct}%` }}
        />
        <div
          className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 ${youColor} rounded-full ring-2 ring-cream shadow-sm`}
          style={{ left: `calc(${youPct}% - 6px)` }}
        />
      </div>
      <div className="text-xs text-slate">
        Your <span className="text-ink font-medium">{fmt(actual)}</span>{" "}
        {inverted
          ? actual <= bench.mid ? "is below average — that's good for cost-per-result." : actual > bench.high ? "is above the typical range — worth pausing to investigate." : "is within typical range."
          : actual >= bench.mid ? "is above average — strong signal." : "is below average — room to improve."}
      </div>
    </div>
  );
}
