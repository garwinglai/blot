"use client";

import { useState, useMemo } from "react";
import { Squares2X2Icon, TableCellsIcon } from "@heroicons/react/24/outline";
import { useMetaAdSets } from "@/hooks";
import { TableLoading, TableError, TableEmpty, TrendChart, useHorizontalWheelScroll, SortableTh, objectiveMetricLabel, STICKY_FIRST_COL } from "../shared";
import AdSetCard from "./AdSetCard";
import AdSetRow from "./AdSetRow";
import { useAdSetsTableState } from "./useAdSetsTableState";

export default function AdSetsTab({ campaignId, datePreset, objective }) {
  const [viewMode, setViewMode] = useState("table"); // "card" | "table"
  const tableScrollRef = useHorizontalWheelScroll();
  const { adsets, isLoading, error } = useMetaAdSets({ campaignId, datePreset });
  const { processedAdSets, sortConfig, handleSort, clearAllFilters } = useAdSetsTableState(adsets, objective);

  // Recent-window spend (yesterday — a full completed day) fetched alongside the
  // viewed range so the "Not spending" flag holds no matter which date filter is
  // active, not just when the user happens to be viewing today. Yesterday avoids
  // intraday noise (a healthy ad set reads $0 at 2am); brand-new ad sets are
  // excluded by age inside adSetHealth.
  const { adsets: recentAdsets, isLoading: recentLoading } = useMetaAdSets({ campaignId, datePreset: "yesterday" });
  const recentSpendById = useMemo(() => {
    const m = new Map();
    for (const a of recentAdsets) m.set(a.id, a.insights?.spend ?? 0);
    return m;
  }, [recentAdsets]);
  const recentSpendFor = (id) => (recentLoading ? undefined : recentSpendById.get(id) ?? 0);

  // Winner = lowest cost per result among ad sets that actually have results.
  const winnerId = useMemo(() => {
    let best = null;
    for (const a of processedAdSets) {
      const cpr = a.insights?.costPerResult;
      if (cpr > 0 && (best === null || cpr < best.cpr)) best = { id: a.id, cpr };
    }
    return processedAdSets.length > 1 ? best?.id : null;
  }, [processedAdSets]);

  // Ad sets for the trend's entity filter + line labels (insights rows carry
  // only ids).
  const entities = useMemo(() => adsets.map((a) => ({ id: a.id, name: a.name })), [adsets]);

  if (isLoading) return <TableLoading message="Loading ad sets..." />;
  if (error) return <TableError message={error} />;
  if (adsets.length === 0) return <TableEmpty message="No ad sets found for this campaign" />;

  return (
    <div>
      <TrendChart objectId={campaignId} level="adset" entities={entities} datePreset={datePreset} className="mb-8" />

      <div className="flex flex-wrap items-center justify-start gap-3 mb-4">
        <div className="flex items-center gap-1 shrink-0 h-[34px]">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            title="Table view"
            className={`flex items-center justify-center h-[34px] w-9 rounded-lg transition-colors ${viewMode === "table" ? "bg-plum/15 text-plum" : "text-slate hover:bg-slate/10"}`}
          >
            <TableCellsIcon className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("card")}
            title="Card view"
            className={`flex items-center justify-center h-[34px] w-9 rounded-lg transition-colors ${viewMode === "card" ? "bg-plum/15 text-plum" : "text-slate hover:bg-slate/10"}`}
          >
            <Squares2X2Icon className="w-5 h-5" />
          </button>
        </div>
      </div>

      {viewMode === "card" ? (
        <div className="space-y-4">
          {processedAdSets.map((adset) => (
            <AdSetCard
              key={adset.id}
              adset={adset}
              objective={objective}
              isTop={adset.id === winnerId}
              recentSpend={recentSpendFor(adset.id)}
            />
          ))}
        </div>
      ) : processedAdSets.length > 0 ? (
        <div ref={tableScrollRef} className="rounded-xl border border-slate/10 overflow-auto bg-card/50 max-h-[calc(100vh-14rem)] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate/10 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/30">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-slate/10 bg-slate/5">
                <SortableTh label="Ad set name" columnId="name" align="left" sortConfig={sortConfig} onSort={handleSort} className={STICKY_FIRST_COL} />
                <th className="p-3 text-left text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap">Targeting</th>
                <SortableTh label="Status" columnId="status" align="left" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Budget" columnId="budget" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Spend" columnId="spend" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label={objectiveMetricLabel(objective)} columnId="efficiency" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Frequency" columnId="frequency" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="CTR" columnId="ctr" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Impressions" columnId="impressions" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Reach" columnId="reach" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Clicks" columnId="clicks" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Results" columnId="results" sortConfig={sortConfig} onSort={handleSort} />
              </tr>
            </thead>
            <tbody>
              {processedAdSets.map((adset) => (
                <AdSetRow key={adset.id} adset={adset} objective={objective} recentSpend={recentSpendFor(adset.id)} />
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
