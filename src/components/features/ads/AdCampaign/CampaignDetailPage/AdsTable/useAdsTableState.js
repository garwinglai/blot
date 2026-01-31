import { useState, useMemo } from "react";
import { ADS_COLUMNS } from "./adsTableColumns";

export { ADS_COLUMNS };

export function useAdsTableState(ads) {
  const [sortConfig, setSortConfig] = useState({ column: "spend", direction: "desc" });
  const [filters, setFilters] = useState({});

  // Get unique values for select filters
  const statusOptions = useMemo(() => {
    if (!ads.length) return [];
    return [...new Set(ads.map((ad) => ad.status))].sort();
  }, [ads]);

  const adsetOptions = useMemo(() => {
    if (!ads.length) return [];
    return [...new Set(ads.map((ad) => ad.adsetName).filter(Boolean))].sort();
  }, [ads]);

  // Apply filters and sorting
  const processedAds = useMemo(() => {
    let result = [...ads];

    // Apply filters
    Object.entries(filters).forEach(([columnId, filterValue]) => {
      if (!filterValue) return;
      const column = ADS_COLUMNS.find((c) => c.id === columnId);
      if (!column) return;
      result = result.filter((ad) => {
        const value = column.accessor(ad);
        return typeof value === "string" ? value.toLowerCase().includes(filterValue.toLowerCase()) : true;
      });
    });

    // Apply sorting
    if (sortConfig.column) {
      const column = ADS_COLUMNS.find((c) => c.id === sortConfig.column);
      if (column) {
        result.sort((a, b) => {
          const aVal = column.accessor(a);
          const bVal = column.accessor(b);
          if (typeof aVal === "string") {
            const cmp = aVal.localeCompare(bVal);
            return sortConfig.direction === "asc" ? cmp : -cmp;
          }
          return sortConfig.direction === "asc" ? aVal - bVal : bVal - aVal;
        });
      }
    }

    return result;
  }, [ads, filters, sortConfig]);

  const handleSort = (columnId, direction) => setSortConfig({ column: columnId, direction });
  const handleFilter = (columnId, value) => setFilters((prev) => ({ ...prev, [columnId]: value }));
  const clearFilter = (columnId) => setFilters((prev) => { const next = { ...prev }; delete next[columnId]; return next; });
  const clearAllFilters = () => setFilters({});

  const getOptionsForColumn = (columnId) => {
    if (columnId === "status") return statusOptions;
    if (columnId === "adsetName") return adsetOptions;
    return null;
  };

  return {
    processedAds,
    sortConfig,
    filters,
    handleSort,
    handleFilter,
    clearFilter,
    clearAllFilters,
    getOptionsForColumn,
  };
}
