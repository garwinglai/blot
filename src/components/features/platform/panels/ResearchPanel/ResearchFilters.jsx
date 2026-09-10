"use client";

import { FilterSelect } from "@/components/ui";
import { SORT_OPTIONS } from "@/lib/ads/research/sortResearchAds";

/**
 * How the loaded result set is ORDERED. Free — it reorders ads already fetched
 * and never hits the network. The only paid action in the panel is Load more.
 *
 * ⚠️ THE ALL / VIDEO / STATIC CHIPS THAT USED TO SIT HERE ARE GONE, NOT LOST.
 * They became the Format control in AdLibraryToolbar, which does the same job
 * with one more bucket (carousel) and stands beside the industry and running-time
 * filters instead of a row below them. Two rows of filters, one above the grid
 * and one below the heading, was the same decision asked twice.
 *
 * There is still no meme option on purpose: Meta filters on memes in search but
 * never labels them on the ads it returns, so we can't tell one locally. Memes
 * are a new search, not a view.
 */
/**
 * ⚠️ IT WAS A NATIVE <select>, WHICH IS A DIFFERENT VISUAL LANGUAGE. It opened
 * an OS menu, sat 27px tall against 36px filters, and drew its own chevron — in
 * a panel where every other dropdown is paper, silver and a plum check. Two
 * controls over one wall of ads that do not look alike read as two features.
 * FilterSelect is that shared control; see its own note.
 *
 * The options and the values are untouched. This reorders ads already fetched
 * and never hits the network.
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
