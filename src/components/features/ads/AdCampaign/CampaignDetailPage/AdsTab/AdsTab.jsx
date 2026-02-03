"use client";

import { useState, useMemo } from "react";
import { Squares2X2Icon, TableCellsIcon } from "@heroicons/react/24/outline";
import { useMetaAds } from "@/hooks";
import { TableLoading, TableError, TableEmpty } from "../shared";
import { useAdsTableState } from "./useAdsTableState";
import SortFilterBar from "./SortFilterBar";
import AdCard from "./AdCard";
import AdRow from "./AdRow";

function groupAdsByAdSet(ads) {
  const map = {};
  ads.forEach((ad) => {
    const key = ad.adsetId || ad.adsetName || "unknown";
    if (!map[key]) map[key] = { adsetId: key, adsetName: ad.adsetName || "—", ads: [] };
    map[key].ads.push(ad);
  });
  const groups = Object.values(map);
  groups.sort((a, b) => {
    const spendA = a.ads.reduce((s, ad) => s + (ad.insights?.spend || 0), 0);
    const spendB = b.ads.reduce((s, ad) => s + (ad.insights?.spend || 0), 0);
    return spendB - spendA;
  });
  return groups;
}

export default function AdsTab({ campaignId, datePreset }) {
  const [viewMode, setViewMode] = useState("card"); // "card" | "table"
  const { ads, isLoading, error } = useMetaAds({ campaignId, datePreset });
  const {
    processedAds,
    sortConfig,
    filters,
    handleSort,
    handleFilter,
    clearFilter,
    clearAllFilters,
    getOptionsForColumn,
  } = useAdsTableState(ads);

  const groups = useMemo(() => groupAdsByAdSet(processedAds), [processedAds]);

  if (isLoading) return <TableLoading message="Loading ads..." />;
  if (error) return <TableError message={error} />;
  if (ads.length === 0) return <TableEmpty message="No ads found for this campaign" />;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <SortFilterBar
          sortConfig={sortConfig}
          onSort={handleSort}
          filters={filters}
          onFilter={handleFilter}
          onClearFilter={clearFilter}
          onClearAllFilters={clearAllFilters}
          statusOptions={getOptionsForColumn("status")}
        />
        <div className="flex items-center gap-1 shrink-0 h-[34px]">
          <button
            type="button"
            onClick={() => setViewMode("card")}
            title="Card view"
            className={`flex items-center justify-center h-[34px] w-9 rounded-lg transition-colors ${viewMode === "card" ? "bg-plum/15 text-plum" : "text-slate hover:bg-slate/10"}`}
          >
            <Squares2X2Icon className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            title="Table view"
            className={`flex items-center justify-center h-[34px] w-9 rounded-lg transition-colors ${viewMode === "table" ? "bg-plum/15 text-plum" : "text-slate hover:bg-slate/10"}`}
          >
            <TableCellsIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      {viewMode === "card" ? (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.adsetId}>
              <h3 className="text-sm font-medium text-ink mb-3">{group.adsetName}</h3>
              <div className="space-y-4">
                {group.ads.map((ad) => (
                  <AdCard key={ad.id} ad={ad} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : processedAds.length > 0 ? (
        <div className="rounded-xl border border-slate/10 overflow-auto bg-white/50 max-h-[calc(100vh-14rem)] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate/10 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/30">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-slate/10 bg-slate/5">
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Creative</th>
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Ad name</th>
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Status</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Spend</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Cost/Result</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Frequency</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">CTR</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Conv %</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Impressions</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Reach</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Clicks</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Results</th>
              </tr>
            </thead>
            <tbody>
              {processedAds.map((ad) => (
                <AdRow key={ad.id} ad={ad} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {processedAds.length === 0 && ads.length > 0 && (
        <NoResultsMessage onClear={clearAllFilters} />
      )}
    </div>
  );
}

function NoResultsMessage({ onClear }) {
  return (
    <div className="p-6 text-center text-sm text-slate">
      No ads match your filters.{" "}
      <button onClick={onClear} className="text-plum hover:underline">
        Clear all filters
      </button>
    </div>
  );
}
