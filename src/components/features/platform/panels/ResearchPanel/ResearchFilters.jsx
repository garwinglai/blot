"use client";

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
export default function ResearchFilters({ sortBy, onSortChange }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <label className="ml-auto flex items-center gap-1.5 text-xs text-slate">
        <span className="sr-only">Sort ads by</span>
        <select
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value)}
          className="bg-transparent text-xs text-slate hover:text-ink focus:text-ink border border-slate/20 rounded-md px-2 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-slate/30 transition-colors"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
