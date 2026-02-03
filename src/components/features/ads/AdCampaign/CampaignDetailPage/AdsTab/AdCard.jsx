"use client";

import { formatCurrency, FrequencyBadge, RowFunnel } from "../shared";
import CreativePreview from "./CreativePreview";

function Metric({ label, value, valueClass = "text-ink" }) {
  return (
    <div>
      <p className="text-[10px] text-slate/80 uppercase tracking-wide">{label}</p>
      <p className={`text-sm font-medium tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

export default function AdCard({ ad }) {
  const { insights, creative } = ad;
  const statusColor = ad.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const convPct =
    insights?.clicks > 0 && insights?.conversions != null
      ? `${((insights.conversions / insights.clicks) * 100).toFixed(1)}%`
      : "—";

  return (
    <article className="rounded-xl border border-slate/10 bg-white/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0 flex-1">
          <div className="shrink-0">
            <CreativePreview creative={creative} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-medium text-ink line-clamp-2">{ad.name}</h3>
            <span className={`text-xs font-medium mt-1 block ${statusColor}`}>{ad.status}</span>
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end">
          <p className="text-[10px] text-slate/80 uppercase tracking-wide">Spend</p>
          <span className="text-md font-semibold text-ink tabular-nums">{formatCurrency(insights?.spend)}</span>
        </div>
      </div>

      <div className="flex gap-6">
        <div className="flex-1 grid grid-cols-2 gap-4 items-start">
          <Metric label="Cost/Result" value={formatCurrency(insights?.costPerResult)} />
          <div>
            <p className="text-[10px] text-slate/80 uppercase tracking-wide">Frequency</p>
            <span className="text-sm font-medium">
              <FrequencyBadge frequency={insights?.frequency} />
            </span>
          </div>
          <Metric
            label="CTR"
            value={insights?.ctr ? `${insights.ctr.toFixed(2)}%` : "—"}
            valueClass="text-slate"
          />
          <Metric
            label="Conv %"
            value={convPct}
            valueClass="text-slate"
          />
        </div>
        <div className="flex-1 min-w-0 flex justify-end max-w-[280px]">
          <RowFunnel insights={insights} />
        </div>
      </div>
    </article>
  );
}
