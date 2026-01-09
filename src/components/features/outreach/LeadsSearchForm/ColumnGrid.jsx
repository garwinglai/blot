"use client";

import { ALL_ENRICHMENTS, ENRICHMENT_CATEGORIES } from "@/data/leadEnrichments";

export function ColumnGrid({ selectedColumns, onToggle }) {
  const requiredEnrichments = ALL_ENRICHMENTS.filter((e) => e.required);
  const enrichmentsByCategory = Object.keys(ENRICHMENT_CATEGORIES)
    .map((categoryKey) => ({
      key: categoryKey,
      label: ENRICHMENT_CATEGORIES[categoryKey].label,
      enrichments: ALL_ENRICHMENTS.filter((e) => e.category === categoryKey && !e.required),
    }))
    .filter((category) => category.enrichments.length > 0);

  const maxEnrichments = Math.max(...enrichmentsByCategory.map((c) => c.enrichments.length));

  return (
    <div className="space-y-2">
      {/* Mandatory columns */}
      <div className="grid items-center gap-x-2 gap-y-1" style={{ gridTemplateColumns: `80px repeat(${maxEnrichments}, minmax(0, 100px))` }}>
        <span className="text-xs font-medium text-slate/70 uppercase tracking-wide">Mandatory:</span>
        {requiredEnrichments.map((col) => (
          <span key={col.key} className="px-2 py-1 text-sm bg-slate text-paper">[{col.label}]</span>
        ))}
        {Array.from({ length: maxEnrichments - requiredEnrichments.length }).map((_, i) => (
          <div key={`empty-mandatory-${i}`} />
        ))}
      </div>

      {/* Optional column sections */}
      {enrichmentsByCategory.map((category) => (
        <div
          key={category.key}
          className="grid items-center gap-x-2 gap-y-1"
          style={{ gridTemplateColumns: `80px repeat(${maxEnrichments}, minmax(0, 100px))` }}
        >
          <span className="text-xs font-medium text-slate/70 uppercase tracking-wide">{category.label}:</span>
          {category.enrichments.map((col) => {
            const isSelected = selectedColumns.has(col.key);
            return (
              <button
                key={col.key}
                onClick={() => onToggle(col.key)}
                className={`px-2 py-1 text-sm transition-colors text-left cursor-pointer ${isSelected ? "bg-ink text-paper" : "text-slate hover:text-ink"}`}
              >
                [{col.label}]
              </button>
            );
          })}
          {Array.from({ length: maxEnrichments - category.enrichments.length }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}
        </div>
      ))}
    </div>
  );
}
