"use client";

import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The keyword box for Meta's Ad Library.
 *
 * ⚠️ THIS TAB USED TO HAVE NO WAY IN. The only way to put ads on it was to ask
 * Blot in chat, which made a keyword search — the cheapest, most obvious thing a
 * media buyer does twenty times a day — a conversation. Anyone who came here to
 * look up one brand found a grid with no box.
 *
 * ⚠️ IT SEARCHES ON SUBMIT, NOT AS YOU TYPE, AND THAT IS THE DIFFERENCE BETWEEN
 * THIS AND CompetitorInput. That one resolves a name against a list of pages, so
 * a pause in typing is a fair moment to go looking. This one runs a full Ad
 * Library page — 50 ads, one provider call — and the result is the whole screen.
 * Firing it on a pause would spend a search on "mer", "meri" and "merin" on the
 * way to "merino". Enter and the button are the same commitment, deliberately.
 *
 * ⚠️ THE X CLEARS THE RESULTS TOO, and the label says so. A search field's X
 * normally clears only the text, but here the text and the grid under it are the
 * same thing: leaving twenty ads on screen under an empty box would say the box
 * did not describe them.
 */
export default function AdLibrarySearch({ value, onChange, onSubmit, onClear, searching }) {
  const term = value.trim();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (term && !searching) onSubmit(term);
      }}
      className="flex items-center gap-2"
    >
      <div className="relative min-w-0 flex-1">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={searching}
          enterKeyHint="search"
          placeholder="Search by keyword or brand name"
          aria-label="Search Meta's Ad Library"
          className="w-full rounded-lg border border-slate/20 bg-transparent py-2 pl-8 pr-8 text-[13px] text-ink placeholder:text-slate/70 focus:border-slate/40 focus:outline-none disabled:opacity-50"
        />
        {value && !searching && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search and results"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate transition-colors hover:text-ink"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <button
        type="submit"
        disabled={!term || searching}
        className="shrink-0 rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {searching ? "Searching…" : "Search"}
      </button>
    </form>
  );
}
