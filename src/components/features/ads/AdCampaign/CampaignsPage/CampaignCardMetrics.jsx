"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";

function formatCurrency(cents) {
  if (!cents) return "$0.00";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

const FUNNEL_STAGES = [
  { key: "impressions", label: "Impr", className: "border-l-plum/40 bg-plum/5" },
  { key: "reach", label: "Reach", className: "border-l-grape/40 bg-grape/5" },
  { key: "clicks", label: "Clicks", className: "border-l-grape/40 bg-grape/5" },
  { key: "results", label: "Results", className: "border-l-apricot/40 bg-apricot/5" },
];

const META_INSIGHTS_RETENTION_MS = 37 * 30 * 24 * 60 * 60 * 1000;

export default function CampaignCardMetrics({ insights, endTime, createdTime }) {
  const ageReference = endTime || createdTime;
  const isDataAgedOut =
    ageReference && Date.now() - new Date(ageReference).getTime() > META_INSIGHTS_RETENTION_MS;
  const hasNoMetrics =
    !insights ||
    (!insights.spend &&
      !insights.impressions &&
      !insights.reach &&
      !insights.clicks);

  if (isDataAgedOut && hasNoMetrics) {
    return (
      <div className="mt-4 pt-4 border-t border-slate/10">
        <p className="text-xs text-slate/70">
          Older than 3 years. Meta has cleared the performance data.
        </p>
      </div>
    );
  }

  const values = {
    impressions: insights?.impressions,
    reach: insights?.reach,
    clicks: insights?.clicks,
    results: insights?.conversions,
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate/10 relative">
      <div className="grid grid-cols-3 gap-2">
        <MetricItem label="Spend" value={formatCurrency(insights?.spend)} />
        <MetricItem label="Results" value={formatNumber(insights?.conversions)} />
        <MetricItem label="Cost/Result" value={formatCurrency(insights?.costPerResult)} />
      </div>
      <div className="grid grid-cols-2 gap-1.5 mt-2">
        {FUNNEL_STAGES.map(({ key, label, className }) => (
          <div
            key={key}
            className={`rounded border-l-2 px-2 py-1 ${className}`}
            title={key === "results" ? "Conversions" : label}
          >
            <p className="text-[10px] text-slate/70 uppercase tracking-wide">{label}</p>
            <p className="text-xs font-medium text-ink/90 tabular-nums leading-tight">
              {formatNumber(values[key])}
            </p>
          </div>
        ))}
      </div>
      <div className="flex justify-end mt-1.5 group relative">
        <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
        <div className="absolute right-0 bottom-full mb-2 z-20 hidden group-hover:block">
          <div className="bg-coal text-white text-xs p-3 rounded-lg shadow-lg w-56">
            <p className="font-medium mb-2">Metrics</p>
            <ul className="space-y-1.5">
              <li><span className="text-white/70">Spend:</span> Total spent</li>
              <li><span className="text-white/70">Results:</span> Conversions</li>
              <li><span className="text-white/70">Cost/Result:</span> Avg. per conversion</li>
              <li><span className="text-white/70">Funnel:</span> Impressions → Reach → Clicks → Results</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricItem({ label, value }) {
  return (
    <div>
      <p className="text-[10px] text-slate/70 uppercase tracking-wide">{label}</p>
      <p className="text-sm font-medium text-ink tabular-nums">{value}</p>
    </div>
  );
}
