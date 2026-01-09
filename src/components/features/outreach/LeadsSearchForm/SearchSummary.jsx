"use client";

import { ALL_ENRICHMENTS } from "@/data/leadEnrichments";

export function SearchSummary({ query, selectedColumns, maxResults }) {
  const columnLabels = ALL_ENRICHMENTS.filter(
    (e) => selectedColumns.has(e.key) || e.required
  ).map((e) => e.label);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-slate/70 uppercase tracking-wide mb-1">
          Looking for
        </p>
        <p className="text-ink">{query}</p>
      </div>
      <div>
        <p className="text-xs font-medium text-slate/70 uppercase tracking-wide mb-1">
          Columns
        </p>
        <p className="text-ink">{columnLabels.join(", ")}</p>
      </div>
      <div>
        <p className="text-xs font-medium text-slate/70 uppercase tracking-wide mb-1">
          Count
        </p>
        <p className="text-ink">Up to {maxResults} leads</p>
      </div>
    </div>
  );
}
