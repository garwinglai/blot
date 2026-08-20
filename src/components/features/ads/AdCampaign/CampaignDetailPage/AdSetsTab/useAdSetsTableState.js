import { useState, useMemo } from "react";
import { buildAdsetsColumns } from "./adsetsTableColumns";

export function useAdSetsTableState(adsets, objective) {
  const [sortConfig, setSortConfig] = useState({ column: "spend", direction: "desc" });
  const [filters, setFilters] = useState({});

  const columns = useMemo(() => buildAdsetsColumns(objective), [objective]);

  // Drawn through the column's own accessor so the filter offers the same words
  // the cells show (On / Off), not the Meta statuses they replaced.
  const statusOptions = useMemo(() => {
    if (!adsets.length) return [];
    const status = columns.find((c) => c.id === "status");
    if (!status) return [];
    return [...new Set(adsets.map(status.accessor))].filter(Boolean).sort();
  }, [adsets, columns]);

  const processedAdSets = useMemo(() => {
    let result = [...adsets];

    Object.entries(filters).forEach(([columnId, filterValue]) => {
      if (!filterValue) return;
      const column = columns.find((c) => c.id === columnId);
      if (!column) return;
      result = result.filter((adset) => {
        const value = column.accessor(adset);
        if (column.filterType === "select") return String(value) === filterValue;
        if (typeof value === "string") return value.toLowerCase().includes(filterValue.toLowerCase());
        return true;
      });
    });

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
          const aStr = String(aVal ?? "");
          const bStr = String(bVal ?? "");
          const cmp = aStr.localeCompare(bStr);
          return sortConfig.direction === "asc" ? cmp : -cmp;
        });
      }
    }

    return result;
  }, [adsets, filters, sortConfig, columns]);

  const handleSort = (columnId, direction) => setSortConfig({ column: columnId, direction });
  const handleFilter = (columnId, value) => setFilters((prev) => ({ ...prev, [columnId]: value }));
  const clearFilter = (columnId) =>
    setFilters((prev) => {
      const next = { ...prev };
      delete next[columnId];
      return next;
    });
  const clearAllFilters = () => setFilters({});

  const getOptionsForColumn = (columnId) => {
    if (columnId === "status") return statusOptions;
    return null;
  };

  return {
    processedAdSets,
    sortConfig,
    filters,
    handleSort,
    handleFilter,
    clearFilter,
    clearAllFilters,
    getOptionsForColumn,
  };
}
