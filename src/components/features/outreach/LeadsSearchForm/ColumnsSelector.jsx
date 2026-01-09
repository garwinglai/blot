"use client";

import { ALL_ENRICHMENTS } from "@/data/leadEnrichments";
import { ColumnGrid } from "./ColumnGrid";
import { CountSelector } from "./CountSelector";

export function ColumnsSelector({ selectedColumns, setSelectedColumns, maxResults, setMaxResults }) {
  const toggleColumn = (key) => {
    const enrichment = ALL_ENRICHMENTS.find((e) => e.key === key);
    if (enrichment?.required) return;

    const newSet = new Set(selectedColumns);
    if (newSet.has(key)) {
      newSet.delete(key);
    } else {
      newSet.add(key);
    }
    setSelectedColumns(newSet);
  };

  return (
    <div className="space-y-5">
      <ColumnGrid selectedColumns={selectedColumns} onToggle={toggleColumn} />
      <CountSelector maxResults={maxResults} setMaxResults={setMaxResults} />
    </div>
  );
}
