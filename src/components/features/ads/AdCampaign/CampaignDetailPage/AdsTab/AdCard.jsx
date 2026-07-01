"use client";

import { formatCurrency, formatNumber, FlowBar, MetricStat, objectiveHeadline, objectiveResultLabel } from "../shared";
import CreativePreview from "./CreativePreview";

function StatusPill({ status }) {
  const tone = status === "Active" ? "text-sage" : status === "Rejected" ? "text-apricot-deep" : "text-slate";
  const dot = status === "Active" ? "bg-sage" : status === "Rejected" ? "bg-apricot-deep" : "bg-slate/40";
  return (
    <span className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}

export default function AdCard({ ad, isTop, objective }) {
  const { insights, creative } = ad;
  const metric = objectiveHeadline(insights, objective);

  return (
    <article className="rounded-xl border border-slate/10 bg-card/50 p-5 space-y-4">
      <div className="flex items-start gap-4">
        <div className="shrink-0">
          <CreativePreview creative={creative} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {isTop && <span title="Best cost per result">🏆</span>}
              <h3 className="font-medium text-ink truncate">{ad.name}</h3>
            </div>
            <div className="shrink-0 flex items-center gap-3">
              {ad.hasIssues && <span className="text-[10px] uppercase tracking-wide text-apricot-deep">Issue</span>}
              <StatusPill status={ad.status} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 @min-[440px]:grid-cols-4 gap-3">
        <MetricStat label="Spend" value={formatCurrency(insights?.spend)} />
        <MetricStat label={metric.label} value={metric.value} />
        <MetricStat label={objectiveResultLabel(objective)} value={formatNumber(insights?.conversions)} />
        <MetricStat label="CTR" value={insights?.ctr != null ? `${Number(insights.ctr).toFixed(2)}%` : "—"} />
      </div>

      <div className="pt-1 border-t border-slate/10">
        <p className="text-[10px] uppercase tracking-wide text-slate/60 pt-3 mb-2">Conversion flow</p>
        <FlowBar insights={insights} objective={objective} />
      </div>
    </article>
  );
}
