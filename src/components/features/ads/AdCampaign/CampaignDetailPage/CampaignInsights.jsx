"use client";

import InsightCard from "./InsightCard";

export default function CampaignInsights({ campaign }) {
  const { insights, dailyBudget } = campaign;

  const metrics = [
    { label: "Total Spend", value: formatCurrency(insights.spend), subtext: `of ${formatCurrency(dailyBudget)}/day` },
    { label: "Impressions", value: formatNumber(insights.impressions) },
    { label: "Clicks", value: formatNumber(insights.clicks) },
    { label: "CTR", value: `${insights.ctr?.toFixed(2) || 0}%`, highlight: insights.ctr > 2 },
    { label: "Conversions", value: formatNumber(insights.conversions) },
    { label: "Cost per Result", value: formatCurrency(insights.costPerResult) },
  ];

  return (
    <div>
      <h2 className="text-lg font-medium text-ink mb-4">Performance</h2>
      <div className="grid grid-cols-3 gap-4">
        {metrics.map((metric) => (
          <InsightCard key={metric.label} {...metric} />
        ))}
      </div>
    </div>
  );
}

function formatCurrency(cents) {
  if (!cents) return "$0.00";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toLocaleString();
}
