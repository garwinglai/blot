"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { formatCurrency, formatNumber } from "../shared";

export default function PerformanceMetrics({ campaign }) {
  const { insights } = campaign;

  const primaryMetrics = [
    { label: "Spend", value: formatCurrency(insights?.spend) },
    { label: "Results", value: formatNumber(insights?.conversions) },
    { label: "Cost/Result", value: formatCurrency(insights?.costPerResult) },
    { label: "ROAS", value: insights?.purchaseRoas ? `${insights.purchaseRoas.toFixed(2)}x` : "—" },
  ];

  const engagementMetrics = [
    { label: "Impressions", value: formatNumber(insights?.impressions) },
    { label: "Reach", value: formatNumber(insights?.reach) },
    { label: "Clicks", value: formatNumber(insights?.clicks) },
    { label: "CTR", value: insights?.ctr ? `${insights.ctr.toFixed(2)}%` : "0%" },
    { label: "CPC", value: formatCurrency(insights?.cpc) },
    { label: "CPM", value: formatCurrency(insights?.cpm) },
  ];

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-medium text-ink">Performance</h2>
        <MetricsTooltip />
      </div>
      
      <div className="grid grid-cols-4 gap-4 mb-4">
        {primaryMetrics.map((metric) => (
          <div key={metric.label} className="bg-slate/5 rounded-xl p-4">
            <p className="text-xs text-slate mb-1">{metric.label}</p>
            <p className="text-xl font-semibold text-ink">{metric.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-6 gap-3">
        {engagementMetrics.map((metric) => (
          <div key={metric.label} className="bg-slate/5 rounded-lg p-3">
            <p className="text-xs text-slate mb-1">{metric.label}</p>
            <p className="text-sm font-medium text-ink">{metric.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function MetricsTooltip() {
  return (
    <div className="group relative">
      <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
      <div className="absolute right-0 top-full mt-2 z-20 hidden group-hover:block">
        <div className="bg-ink text-white text-xs p-3 rounded-lg shadow-lg w-64">
          <p className="font-medium mb-2">Metrics Guide</p>
          <ul className="space-y-1.5">
            <li><span className="text-white/70">Spend:</span> Total amount spent</li>
            <li><span className="text-white/70">Results:</span> Total conversions</li>
            <li><span className="text-white/70">Cost/Result:</span> Avg. cost per conversion</li>
            <li><span className="text-white/70">ROAS:</span> Return on ad spend</li>
            <li><span className="text-white/70">CTR:</span> Click-through rate</li>
            <li><span className="text-white/70">CPC/CPM:</span> Cost per click/1K impressions</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
