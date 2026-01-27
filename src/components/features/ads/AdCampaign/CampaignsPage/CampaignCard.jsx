"use client";

import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";

const STATUS_STYLES = {
  active: "bg-emerald-100 text-emerald-700",
  paused: "bg-amber-100 text-amber-700",
  draft: "bg-slate/20 text-slate",
};

export default function CampaignCard({ campaign }) {
  const { id, name, objective, status, dailyBudget, insights } = campaign;
  const statusStyle = STATUS_STYLES[status.toLowerCase()] || STATUS_STYLES.draft;

  return (
    <Link
      href={`/ads/campaign/${id}`}
      className="block p-4 rounded-lg border border-slate/20 hover:border-plum/30 hover:bg-plum/5 transition-colors"
    >
      <div className="flex items-center justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-1">
            <h3 className="text-base font-medium text-ink truncate">{name}</h3>
            <span className={`px-2 py-0.5 text-xs rounded-full ${statusStyle}`}>
              {status}
            </span>
          </div>
          <p className="text-sm text-slate">{objective}</p>
        </div>

        <div className="flex items-center gap-8">
          <MetricItem label="Spend" value={formatCurrency(insights?.spend)} />
          <MetricItem label="Impressions" value={formatNumber(insights?.impressions)} />
          <MetricItem label="Clicks" value={formatNumber(insights?.clicks)} />
          <MetricItem label="CTR" value={`${insights?.ctr?.toFixed(2) || 0}%`} />
          <ChevronRightIcon className="w-5 h-5 text-slate" />
        </div>
      </div>
    </Link>
  );
}

function MetricItem({ label, value }) {
  return (
    <div className="text-right">
      <p className="text-xs text-slate">{label}</p>
      <p className="text-sm font-medium text-ink">{value}</p>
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
  return num.toString();
}
