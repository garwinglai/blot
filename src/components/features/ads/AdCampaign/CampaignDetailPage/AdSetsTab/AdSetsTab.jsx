"use client";

import { useState } from "react";
import { Squares2X2Icon, TableCellsIcon } from "@heroicons/react/24/outline";
import { useMetaAdSets } from "@/hooks";
import { TableLoading, TableError, TableEmpty } from "../shared";
import AdSetCard from "./AdSetCard";
import AdSetRow from "./AdSetRow";
import AdSetsSortFilterBar from "./AdSetsSortFilterBar";
import { useAdSetsTableState } from "./useAdSetsTableState";

export default function AdSetsTab({ campaignId, datePreset }) {
  const [viewMode, setViewMode] = useState("card"); // "card" | "table"
  const { adsets, isLoading, error } = useMetaAdSets({ campaignId, datePreset });
  const {
    processedAdSets,
    sortConfig,
    filters,
    handleSort,
    handleFilter,
    clearFilter,
    clearAllFilters,
    getOptionsForColumn,
  } = useAdSetsTableState(adsets);

  if (isLoading) return <TableLoading message="Loading ad sets..." />;
  if (error) return <TableError message={error} />;
  if (adsets.length === 0) return <TableEmpty message="No ad sets found for this campaign" />;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <AdSetsSortFilterBar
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
        <div className="space-y-4">
          {processedAdSets.map((adset, idx) => (
            <AdSetCard
              key={adset.id}
              adset={adset}
              isTop={idx === 0 && processedAdSets.length > 1}
            />
          ))}
        </div>
      ) : processedAdSets.length > 0 ? (
        <div className="rounded-xl border border-slate/10 overflow-auto bg-white/50 max-h-[calc(100vh-14rem)] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate/10 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/30">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-slate/10 bg-slate/5">
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Ad set name</th>
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Targeting</th>
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Status</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Spend</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Cost/Result</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Frequency</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Results %</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">CTR</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Impressions</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Reach</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Clicks</th>
                <th className="p-3 text-right text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Results</th>
              </tr>
            </thead>
            <tbody>
              {processedAdSets.map((adset) => (
                <AdSetRow key={adset.id} adset={adset} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {processedAdSets.length === 0 && adsets.length > 0 && (
        <div className="p-6 text-center text-sm text-slate">
          No ad sets match your filters.{" "}
          <button onClick={clearAllFilters} className="text-plum hover:underline">
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );
}
