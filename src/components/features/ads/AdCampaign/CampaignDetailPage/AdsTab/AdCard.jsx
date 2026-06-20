"use client";

import { formatCurrency, FrequencyBadge, FlowBar, MetricStat, objectiveHeadline } from "../shared";
import CreativePreview from "./CreativePreview";

const RANKS = {
  ABOVE_AVERAGE: { text: "Above avg", tone: "text-sage" },
  AVERAGE: { text: "Average", tone: "text-slate" },
  BELOW_AVERAGE_35: { text: "Below avg", tone: "text-apricot-deep" },
  BELOW_AVERAGE_20: { text: "Below avg", tone: "text-apricot-deep" },
  BELOW_AVERAGE_10: { text: "Bottom 10%", tone: "text-apricot-deep" },
};

function rank(r) {
  if (!r || r === "UNKNOWN") return null;
  return RANKS[r] || { text: "Below avg", tone: "text-apricot-deep" };
}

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

function RankStat({ label, value }) {
  const r = rank(value);
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-slate/60 mb-0.5">{label}</p>
      <p className={`text-xs font-medium ${r ? r.tone : "text-slate/50"}`}>{r ? r.text : "—"}</p>
    </div>
  );
}

export default function AdCard({ ad, isTop, objective }) {
  const { insights, creative } = ad;
  const metric = objectiveHeadline(insights, objective);

  const i = insights || {};
  const hasRelevance = i.qualityRanking || i.engagementRateRanking || i.conversionRateRanking;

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

      <div className="grid grid-cols-4 gap-3">
        <MetricStat label="Spend" value={formatCurrency(insights?.spend)} />
        <MetricStat label={metric.label} value={metric.value} />
        <MetricStat label="CTR" value={insights?.ctr ? `${insights.ctr.toFixed(2)}%` : "—"} />
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wide text-slate/60 mb-0.5">Frequency</p>
          <FrequencyBadge frequency={insights?.frequency} />
        </div>
      </div>

      {hasRelevance && (
        <div className="grid grid-cols-3 gap-3">
          <RankStat label="Quality" value={i.qualityRanking} />
          <RankStat label="Engagement" value={i.engagementRateRanking} />
          <RankStat label="Conversion" value={i.conversionRateRanking} />
        </div>
      )}

      <div className="pt-1 border-t border-slate/10">
        <p className="text-[10px] uppercase tracking-wide text-slate/60 pt-3 mb-2">Conversion flow</p>
        <FlowBar insights={insights} objective={objective} />
      </div>
    </article>
  );
}
