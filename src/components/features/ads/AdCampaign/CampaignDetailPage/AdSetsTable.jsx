"use client";

import { useMetaAdSets } from "@/hooks";
import { formatCurrency, formatNumber, TableLoading, TableError, TableEmpty } from "./shared";

export default function AdSetsTable({ campaignId, datePreset }) {
  const { adsets, isLoading, error } = useMetaAdSets({ campaignId, datePreset });

  if (isLoading) return <TableLoading message="Loading ad sets..." />;
  if (error) return <TableError message={error} />;
  if (adsets.length === 0) return <TableEmpty message="No ad sets found for this campaign" />;

  // Sort by spend descending to show top performers first
  const sorted = [...adsets].sort((a, b) => (b.insights?.spend || 0) - (a.insights?.spend || 0));

  return (
    <div className="bg-slate/5 rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate/10">
            <th className="text-left p-3 text-xs text-slate font-medium">Ad Set</th>
            <th className="text-left p-3 text-xs text-slate font-medium">Status</th>
            <th className="text-right p-3 text-xs text-slate font-medium">Spend</th>
            <th className="text-right p-3 text-xs text-slate font-medium">Results</th>
            <th className="text-right p-3 text-xs text-slate font-medium">Cost/Result</th>
            <th className="text-right p-3 text-xs text-slate font-medium">Impressions</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((adset, idx) => (
            <AdSetRow key={adset.id} adset={adset} isTop={idx === 0 && sorted.length > 1} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AdSetRow({ adset, isTop }) {
  const { insights } = adset;
  const statusColor = adset.status === "Active" ? "text-emerald-600" : "text-amber-600";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      <td className="p-3">
        <div className="flex items-center gap-2">
          {isTop && <span title="Top Performer">🏆</span>}
          <span className="font-medium text-ink">{adset.name}</span>
        </div>
      </td>
      <td className={`p-3 ${statusColor}`}>{adset.status}</td>
      <td className="p-3 text-right text-ink">{formatCurrency(insights?.spend)}</td>
      <td className="p-3 text-right text-ink">{formatNumber(insights?.conversions)}</td>
      <td className="p-3 text-right text-ink">{formatCurrency(insights?.costPerResult)}</td>
      <td className="p-3 text-right text-slate">{formatNumber(insights?.impressions)}</td>
    </tr>
  );
}
