"use client";

import { FilterSelect } from "@/components/ui";
import { SORT_OPTIONS } from "@/lib/ads/research/sortResearchAds";

/**
 * How the loaded result set is ORDERED. Free — it reorders ads already fetched
 * and never hits the network. Format filtering lives in AdLibraryToolbar.
 *
 * There is no meme format option on purpose: Meta filters on memes in search but
 * never labels them on the ads it returns, so we can't tell one locally.
 */
const OPTIONS = SORT_OPTIONS.map((o) => ({ key: o.value, label: o.label }));

export default function ResearchFilters({ sortBy, onSortChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="ml-auto">
        <FilterSelect
          label="Sort ads by"
          value={sortBy}
          options={OPTIONS}
          onChange={onSortChange}
          size="sm"
        />
      </div>
    </div>
  );
}
