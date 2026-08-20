import { useState, useMemo } from "react";
import { buildAdsColumns } from "./adsTableColumns";

export function useAdsTableState(ads, objective) {
  const [sortConfig, setSortConfig] = useState({ column: "spend", direction: "desc" });
  const [filters, setFilters] = useState({});

  const columns = useMemo(() => buildAdsColumns(objective), [objective]);

  // Unique values for select filters, drawn through the column's own accessor so
  // the filter offers the same words the cells show (On / Off), not the Meta
  // statuses they replaced.
  const statusOptions = useMemo(() => {
    if (!ads.length) return [];
    const status = columns.find((c) => c.id === "status");
    if (!status) return [];
    return [...new Set(ads.map(status.accessor))].filter(Boolean).sort();
  }, [ads, columns]);

  // Apply filters and sorting
  const processedAds = useMemo(() => {
    let result = [...ads];

    // Apply filters
    Object.entries(filters).forEach(([columnId, filterValue]) => {
      if (!filterValue) return;
      const column = columns.find((c) => c.id === columnId);
      if (!column) return;
      result = result.filter((ad) => {
        const value = column.accessor(ad);
        if (column.filterType === "select") return String(value) === filterValue;
        if (typeof value === "string") return value.toLowerCase().includes(filterValue.toLowerCase());
        return true;
      });
    });

    // Apply sorting
    if (sortConfig.column) {
      const column = columns.find((c) => c.id === sortConfig.column);
      if (column) {
        result.sort((a, b) => {
          const aVal = column.accessor(a);
          const bVal = column.accessor(b);
          const aNum = aVal != null && aVal !== "" ? Number(aVal) : NaN;
          const bNum = bVal != null && bVal !== "" ? Number(bVal) : NaN;
          if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
            return sortConfig.direction === "asc" ? aNum - bNum : bNum - aNum;
          }
          if (typeof aVal === "string" && typeof bVal === "string") {
            const cmp = aVal.localeCompare(bVal);
            return sortConfig.direction === "asc" ? cmp : -cmp;
          }
          return 0;
        });
      }
    }

    return result;
  }, [ads, filters, sortConfig, columns]);

  const handleSort = (columnId, direction) => setSortConfig({ column: columnId, direction });
  const handleFilter = (columnId, value) => setFilters((prev) => ({ ...prev, [columnId]: value }));
  const clearFilter = (columnId) => setFilters((prev) => { const next = { ...prev }; delete next[columnId]; return next; });
  const clearAllFilters = () => setFilters({});

  const getOptionsForColumn = (columnId) => {
    if (columnId === "status") return statusOptions;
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
