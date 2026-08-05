"use client";

import { SORT_OPTIONS } from "@/lib/ads/research/sortResearchAds";

/**
 * View controls for the loaded result set. Everything here is free — it narrows
 * and reorders ads already fetched, and never hits the network. The only paid
 * action in the panel is Load more.
 *
 * Counts sit on the chips so you can see whether a filter is worth clicking
 * before you click it (and whether the search skewed video or static).
 *
 * There is no meme chip on purpose: Meta filters on memes but never labels them
 * on the ads it returns, so we can't tell one locally. Memes are a new search.
 */
export default function ResearchFilters({ counts, mediaFilter, onMediaFilterChange, sortBy, onSortChange }) {
  const chips = [
    { value: "all", label: "All", count: counts.all },
    { value: "video", label: "Video", count: counts.video },
    { value: "static", label: "Static", count: counts.static },
  ];

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="flex items-center gap-1">
        {chips.map((c) => {
          const active = mediaFilter === c.value;
          return (
            <button
              key={c.value}
              type="button"
              onClick={() => onMediaFilterChange(c.value)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                active ? "bg-ink text-paper" : "text-slate hover:text-ink hover:bg-slate/10"
              }`}
            >
              {c.label}
              <span className={active ? "text-paper/60" : "text-slate/65"}>{c.count}</span>
            </button>
          );
        })}
      </div>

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
