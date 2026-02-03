"use client";

import { formatNumber } from "../shared";

function getSublabel(insights, key) {
  if (!insights) return null;
  if (key === "impressions") return insights.frequency != null ? `${Number(insights.frequency).toFixed(1)}× freq` : null;
  if (key === "reach") return "Unique";
  if (key === "clicks") return insights.ctr != null ? `${Number(insights.ctr).toFixed(2)}% CTR` : "CTR %";
  if (key === "conversions") {
    const clicks = insights.clicks || 0;
    const conv = insights.conversions || 0;
    return clicks > 0 ? `${((conv / clicks) * 100).toFixed(1)}% conv.` : "Conv. %";
  }
  return null;
}

const CARDS = [
  { key: "impressions", label: "Impressions", valueKey: "impressions", cardClass: "border-l-plum/40 bg-plum/5" },
  { key: "reach", label: "Reach", valueKey: "reach", cardClass: "border-l-grape/40 bg-grape/5" },
  { key: "clicks", label: "Clicks", valueKey: "clicks", cardClass: "border-l-grape/40 bg-grape/5" },
  { key: "conversions", label: "Results", valueKey: "conversions", cardClass: "border-l-apricot/40 bg-apricot/5" },
];

export default function FunnelMetrics({ campaign }) {
  const insights = campaign?.insights;

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Funnel</h2>
      <div className="grid grid-cols-4 gap-4">
        {CARDS.map(({ key, label, valueKey, cardClass }) => {
          const sublabel = getSublabel(insights, key);
          return (
            <div key={key} className={`rounded-xl p-4 border-l-2 ${cardClass}`}>
              <p className="text-xs text-slate mb-1">{label}</p>
              <p className="text-xl font-semibold text-ink/80 tabular-nums">
                {insights ? formatNumber(insights[valueKey]) : "—"}
              </p>
              {sublabel && (
                <p className="text-xs text-slate/70 mt-2">{sublabel}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
