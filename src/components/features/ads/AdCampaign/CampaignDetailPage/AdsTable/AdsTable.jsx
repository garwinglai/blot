"use client";

import { useMetaAds } from "@/hooks";
import { TableLoading, TableError, TableEmpty } from "../shared";
import { ADS_COLUMNS, useAdsTableState } from "./useAdsTableState";
import ColumnHeader from "./ColumnHeader";
import AdRow from "./AdRow";

export default function AdsTable({ campaignId, datePreset }) {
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

  if (isLoading) return <TableLoading message="Loading ads..." />;
  if (error) return <TableError message={error} />;
  if (ads.length === 0) return <TableEmpty message="No ads found for this campaign" />;

  const isTopPerformerVisible = sortConfig.column === "spend" && sortConfig.direction === "desc";

  return (
    <div className="bg-slate/5 rounded-xl">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate/10">
            {ADS_COLUMNS.map((column) => (
              <ColumnHeader
                key={column.id}
                column={column}
                sortConfig={sortConfig}
                filterValue={filters[column.id]}
                onSort={handleSort}
                onFilter={handleFilter}
                onClearFilter={clearFilter}
                options={getOptionsForColumn(column.id)}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {processedAds.map((ad, idx) => (
            <AdRow 
              key={ad.id} 
              ad={ad} 
              isTop={idx === 0 && processedAds.length > 1 && isTopPerformerVisible} 
            />
          ))}
        </tbody>
      </table>
      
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
