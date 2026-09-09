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
 * ⚠️ IT IS A BOX, NOT A PICKER, AND THE BOX IS PRE-FILLED. An industry dropdown
 * implied Meta classified these ads — it has no industry facet — and it searched
 * the industry's NAME, which is two or three words Meta then has to match all
 * of. This opens holding one word an advertiser would really write ("saas", "pet
 * store"), taken from what the owner sells, and lets them type anything else.
 *
 * ⚠️ THE TWO MODES ARE TWO DIFFERENT QUESTIONS, WHICH IS WHY THEY ARE TABS AND
 * NOT ONE CLEVER BOX. A keyword answers "who is advertising on this phrase"; an
 * advertiser answers "what is this brand running". They take different provider
 * endpoints, resolve differently (a business name has to be POINTED AT, because
 * the Ad Library's first name match is regularly the wrong company), and return
 * different sized corpora — measured on Rhykin Pet Co, the keyword search found
 * 3 of their ads and their library holds 833. Guessing which one an owner meant
 * from what they typed would be wrong often, and wrong in a way that looks like
 * a thin result rather than a misread.
 *
 * ⚠️ THE KEYWORD BOX SEARCHES ON SUBMIT, NOT AS YOU TYPE. A full Ad Library page
 * is one provider call of about seven seconds. Firing on a pause would spend one
 * on "mer", "meri" and "merin" on the way to "merino". The business box is the
 * opposite — it must search as you type, because its whole job is offering names
 * to choose between — so it debounces instead. See BusinessSearch.
 *
 * ⚠️ ONLY ONE OF THE THREE FILTERS COSTS MONEY, AND IT IS NOT THE OBVIOUS ONE.
 * Status is a provider parameter — changing it runs a new search. Format and
 * running time sift ads already on screen and are free forever. The note inside
 * the status list is what keeps four identical-looking controls from lying about
 * which one spends.
 *
 * ⚠️ CAROUSEL IS RECOGNISED, NOT SEARCHED. Meta's media_type offers ALL / VIDEO /
 * MEME / IMAGE_AND_MEME and no carousel bucket, so we can filter the ones a
 * search happened to return but never ask for more of them.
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
      {/* ⚠️ TABS, NOT A DROPDOWN, BECAUSE THE MODE CHANGES WHAT THE BOX BELOW
          DOES. A picker would hide the choice behind a click on the exact
          surface where knowing it is the difference between typing a phrase and
          typing a brand. Both are visible, one is on. */}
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
      {/* ⚠️ THE SUBMIT IS GUARDED ON THE MODE, NOT JUST ON THE TERM. Both boxes
          live inside this one form, so in business mode an Enter that escaped
          BusinessSearch's own handler would run the KEYWORD box's stale phrase —
          a search for something the owner is not even looking at. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "keyword" && term && !searching) onSubmit(term);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        {/* h-[38px] on every control in the row, matching SelectPopover's field
            height — a search box a third taller than the filters beside it reads
            as two rows of chrome that happen to share a line. */}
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
              className="h-[38px] w-full rounded-md border border-silver bg-paper pl-8 pr-[76px] text-sm text-ink placeholder:text-slate/70 hover:border-slate/40 focus:border-plum focus:outline-none disabled:opacity-50"
            />
            {/* ⚠️ A VISIBLE BUTTON, BECAUSE ENTER IS NOT AN AFFORDANCE. The box
                has always searched on submit, and submit was a keypress nobody
                was told about — on a surface that opens pre-filled, an owner who
                edits the phrase and waits is waiting for nothing. */}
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
