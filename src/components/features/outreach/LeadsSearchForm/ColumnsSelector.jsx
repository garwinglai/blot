"use client";

import {
  ALL_ENRICHMENTS,
  ENRICHMENT_CATEGORIES,
  MAX_RESULTS_OPTIONS,
} from "@/data/leadEnrichments";

export function ColumnsSelector({
  selectedColumns,
  setSelectedColumns,
  maxResults,
  setMaxResults,
}) {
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

  // Get required enrichments (email)
  const requiredEnrichments = ALL_ENRICHMENTS.filter((e) => e.required);

  // Group optional enrichments by category
  const enrichmentsByCategory = Object.keys(ENRICHMENT_CATEGORIES).map(
    (categoryKey) => ({
      key: categoryKey,
      label: ENRICHMENT_CATEGORIES[categoryKey].label,
      enrichments: ALL_ENRICHMENTS.filter((e) => e.category === categoryKey && !e.required),
    })
  ).filter((category) => category.enrichments.length > 0);

  // Find max columns needed (for grid)
  const maxEnrichments = Math.max(...enrichmentsByCategory.map((c) => c.enrichments.length));

  return (
    <div className="space-y-5">
      {/* All column sections - grid layout */}
      <div className="space-y-2">
        {/* Mandatory columns */}
        <div className="grid items-center gap-x-2 gap-y-1" style={{ gridTemplateColumns: `80px repeat(${maxEnrichments}, minmax(0, 100px))` }}>
          <span className="text-xs font-medium text-slate/70 uppercase tracking-wide">
            Mandatory:
          </span>
          {requiredEnrichments.map((col) => (
            <span key={col.key} className="px-2 py-1 text-sm bg-slate text-paper">
              [{col.label}]
            </span>
          ))}
          {/* Empty cells to fill the grid */}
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
            {/* Category label */}
            <span className="text-xs font-medium text-slate/70 uppercase tracking-wide">
              {category.label}:
            </span>

            {/* Enrichment options */}
            {category.enrichments.map((col) => {
              const isSelected = selectedColumns.has(col.key);
              return (
                <button
                  key={col.key}
                  onClick={() => toggleColumn(col.key)}
                  className={`
                    px-2 py-1 text-sm transition-colors text-left cursor-pointer
                    ${isSelected
                      ? "bg-ink text-paper"
                      : "text-slate hover:text-ink"
                    }
                  `}
                >
                  [{col.label}]
                </button>
              );
            })}

            {/* Empty cells to fill the grid */}
            {Array.from({ length: maxEnrichments - category.enrichments.length }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
          </div>
        ))}
      </div>

      {/* Divider */}
      <div className="border-t border-silver/30" />

      {/* Count selection */}
      <div>
        <p className="text-xs font-medium text-slate/70 uppercase tracking-wide mb-3">
          And how many?
        </p>
        <div className="flex items-center gap-1 text-sm">
          <span className="text-slate">Get</span>
          {MAX_RESULTS_OPTIONS.map((count, index) => (
            <span key={count} className="flex items-center">
              <button
                onClick={() => setMaxResults(count)}
                className={`
                  px-1 transition-colors cursor-pointer
                  ${maxResults === count
                    ? "text-plum font-medium"
                    : "text-slate/60 hover:text-plum"
                  }
                `}
              >
                {count}
              </button>
              {index < MAX_RESULTS_OPTIONS.length - 1 && (
                <span className="text-slate/40">·</span>
              )}
            </span>
          ))}
          <span className="text-slate">leads</span>
        </div>
      </div>
    </div>
  );
}
