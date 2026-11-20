"use client";

import { useState, useMemo } from "react";
import { Squares2X2Icon, TableCellsIcon } from "@heroicons/react/24/outline";
import { useMetaAds } from "@/hooks";
import { SelectDropdown, Toast } from "@/components/ui";
import { TableLoading, TableError, TableEmpty, TrendChart, useHorizontalWheelScroll, SortableTh, objectiveMetricLabel, useEntityStatusToggle, STICKY_SWITCH_COL, STICKY_NAME_COL } from "../shared";
import { useAdsTableState } from "./useAdsTableState";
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

export default function AdsTab({ campaignId, datePreset, objective }) {
  // Cards lead: the funnel and the four headline numbers are the read people
  // actually come for, and a table row can only show them as columns. The
  // table stays one tap away for comparing many rows at once.
  const [viewMode, setViewMode] = useState("card"); // "card" | "table"
  const [adSetFilter, setAdSetFilter] = useState("all");
  const tableScrollRef = useHorizontalWheelScroll();
  // `follow`: read the numbers the campaign page fetched for every level at once
  // (useCampaignMetaNumbers), so this tab never shows a newer or older moment
  // than the others.
  const { ads, isLoading, error, mutate } = useMetaAds({ campaignId, datePreset, follow: true });
  const { processedAds, sortConfig, handleSort, clearAllFilters } = useAdsTableState(ads, objective);

  // On/off for every ad in this list. Owned here rather than per row so an
  // in-flight change survives a sort, a filter or a refetch re-ordering the
  // table underneath it. `mutate` is what settles each switch on Meta's answer.
  const status = useEntityStatusToggle({ level: "ad", onSettled: mutate });

  // Ad-set filter options — every ad set this campaign's ads belong to, sorted
  // by spend (groupAdsByAdSet already orders that way), plus an "All" default.
  const adSetOptions = useMemo(
    () => [
      { key: "all", label: "All ad sets" },
      ...groupAdsByAdSet(processedAds).map((g) => ({ key: g.adsetId, label: g.adsetName })),
    ],
    [processedAds]
  );

  const visibleAds = useMemo(
    () =>
      adSetFilter === "all"
        ? processedAds
        : processedAds.filter((ad) => (ad.adsetId || ad.adsetName || "unknown") === adSetFilter),
    [processedAds, adSetFilter]
  );

  const groups = useMemo(() => groupAdsByAdSet(visibleAds), [visibleAds]);

  // Winner = lowest cost per result among the ads in view that have results.
  const winnerId = useMemo(() => {
    let best = null;
    for (const ad of visibleAds) {
      const cpr = ad.insights?.costPerResult;
      if (cpr > 0 && (best === null || cpr < best.cpr)) best = { id: ad.id, cpr };
    }
    return visibleAds.length > 1 ? best?.id : null;
  }, [visibleAds]);

  // Ads for the trend's entity filter + line labels (insights rows carry only ids).
  const entities = useMemo(() => ads.map((a) => ({ id: a.id, name: a.name })), [ads]);

  if (isLoading) return <TableLoading message="Loading ads..." />;
  if (error) return <TableError message={error} />;
  if (ads.length === 0) return <TableEmpty message="No ads found for this campaign" />;

  return (
    <div>
      <TrendChart objectId={campaignId} level="ad" entities={entities} datePreset={datePreset} className="mb-8" />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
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
        <SelectDropdown
          value={adSetFilter}
          onChange={setAdSetFilter}
          options={adSetOptions}
          size="sm"
          className="shrink-0"
        />
      </div>

      {viewMode === "card" ? (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.adsetId}>
              <h3 className="text-sm font-medium text-ink mb-3">{group.adsetName}</h3>
              <div className="space-y-4">
                {group.ads.map((ad) => (
                  <AdCard
                    key={ad.id}
                    ad={ad}
                    objective={objective}
                    isTop={ad.id === winnerId}
                    onToggle={status.toggle}
                    pendingOn={status.pendingFor(ad.id)}
                    busy={status.isBusy(ad.id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : visibleAds.length > 0 ? (
        <div ref={tableScrollRef} className="rounded-xl border border-slate/10 overflow-auto bg-card/50 max-h-[calc(100vh-14rem)] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate/10 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/30">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-slate/10 bg-slate/5">
                {/* Status leads, and sorts On above Off, so "what is still
                    running" is one click rather than a read down the table. */}
                <SortableTh label="Status" columnId="status" align="left" sortConfig={sortConfig} onSort={handleSort} className={STICKY_SWITCH_COL} />
                <th className={`p-3 text-left text-[10px] font-medium text-slate uppercase tracking-wide whitespace-nowrap ${STICKY_NAME_COL}`}>Creative</th>
                <SortableTh label="Ad name" columnId="name" align="left" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Spend" columnId="spend" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label={objectiveMetricLabel(objective)} columnId="efficiency" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Frequency" columnId="frequency" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Link CTR" columnId="ctr" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Impressions" columnId="impressions" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Reach" columnId="reach" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Clicks" columnId="clicks" sortConfig={sortConfig} onSort={handleSort} />
                <SortableTh label="Results" columnId="conversions" sortConfig={sortConfig} onSort={handleSort} />
              </tr>
            </thead>
            <tbody>
              {visibleAds.map((ad) => (
                <AdRow
                  key={ad.id}
                  ad={ad}
                  objective={objective}
                  onToggle={status.toggle}
                  pendingOn={status.pendingFor(ad.id)}
                  busy={status.isBusy(ad.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {processedAds.length === 0 && ads.length > 0 && (
        <NoResultsMessage onClear={clearAllFilters} />
      )}

      <Toast
        message={status.toast?.message}
        tone={status.toast?.tone}
        isOpen={!!status.toast}
        onDismiss={status.dismissToast}
      />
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
