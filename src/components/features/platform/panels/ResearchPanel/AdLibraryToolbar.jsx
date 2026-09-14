"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { FilterSelect } from "@/components/ui";
import BusinessSearch from "./BusinessSearch";
import SearchButton from "./SearchButton";

const MODES = [
  { key: "keyword", label: "Search keyword" },
  { key: "business", label: "Search business" },
];

const RUNTIME_OPTIONS = [
  { key: "any", label: "Any time running" },
  { key: "30", label: "Running under 30d" },
  { key: "60", label: "Running under 60d" },
  { key: "90", label: "Running under 90d" },
];

const STATUS_OPTIONS = [
  { key: "ACTIVE", label: "Active" },
  { key: "INACTIVE", label: "Stopped" },
  { key: "ALL", label: "Active + stopped" },
];

/**
 * Everything that decides what is in the grid, in one row.
 *
 * The keyword box opens pre-filled with a word an advertiser would really write
 * ("saas", "pet store"), taken from what the owner sells. Meta has no industry
 * facet to pick from.
 *
 * Keyword and business are separate modes because they are different questions
 * on different provider endpoints. A business has to be picked from a list,
 * since the Ad Library's first name match is often the wrong company. Guessing
 * the mode from the text would look like a thin result rather than a misread.
 *
 * ⚠️ The keyword box searches on submit, not as you type, because each search is
 * a paid provider call of about seven seconds. The business box offers names as
 * you type, so it debounces instead. See BusinessSearch.
 *
 * ⚠️ Only status costs money. It is a provider parameter, so changing it runs a
 * new search. Format and running time filter ads already loaded. The note in the
 * status list says so.
 *
 * Carousel is recognised, not searched. Meta's media_type has no carousel
 * bucket, so we can filter the ones a search returned but never ask for more.
 */
export default function AdLibraryToolbar({
  mode, onModeChange,
  query, onQueryChange, onSubmit, searching,
  business, onBusinessChange, onPickBusiness,
  format, onFormatChange, formatCounts,
  maxDays, onMaxDaysChange,
  status, onStatusChange,
}) {
  const term = query.trim();

  const formatOptions = [
    { key: "all", label: "All formats", count: formatCounts.all },
    { key: "image", label: "Image", count: formatCounts.image },
    { key: "video", label: "Video", count: formatCounts.video },
    { key: "carousel", label: "Carousel", count: formatCounts.carousel },
  ];

  return (
    <div className="space-y-2">
      {/* Tabs, not a dropdown, because the mode changes what the box below does. */}
      <div className="flex items-center gap-1" role="tablist" aria-label="What to search">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            onClick={() => onModeChange(m.key)}
            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
              mode === m.key ? "bg-ink text-paper" : "text-slate hover:bg-slate/10 hover:text-ink"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Wraps rather than shrinks: this is a side panel, and four controls
          squeezed onto one line at 320px is four truncated labels. */}
      {/* ⚠️ Submit is guarded on the mode, not just the term. Both boxes share this
          form, so an Enter that escapes BusinessSearch's handler would otherwise
          run the keyword box's stale phrase. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "keyword" && term && !searching) onSubmit(term);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        {/* h-9 on every control in the row, matching SelectPopover's field height. */}
        {mode === "business" ? (
          <BusinessSearch
            value={business}
            onChange={onBusinessChange}
            onPick={onPickBusiness}
            disabled={searching}
          />
        ) : (
          <div className="relative min-w-[170px] flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              disabled={searching}
              enterKeyHint="search"
              placeholder="Search Meta's Ad Library"
              aria-label="Search Meta's Ad Library"
              // pr-[76px] is the button's width plus its inset. Without it the
              // phrase types straight underneath the button and disappears.
              className="h-9 w-full rounded-md border border-silver bg-paper pl-8 pr-[76px] text-sm text-ink placeholder:text-slate/70 hover:border-slate/40 focus:border-plum focus:outline-none disabled:opacity-50"
            />
            {/* A visible button, because Enter alone is not discoverable on a box
                that opens pre-filled. */}
            <SearchButton disabled={!term || searching} busy={searching} />
          </div>
        )}
        <FilterSelect label="Creative format" value={format} options={formatOptions} onChange={onFormatChange} />
        <FilterSelect label="How long it has been running" value={maxDays} options={RUNTIME_OPTIONS} onChange={onMaxDaysChange} />
        <FilterSelect
          label="Active status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={onStatusChange}
          note="Status runs a new search. The other two filter what's already loaded."
        />
      </form>
    </div>
  );
}
