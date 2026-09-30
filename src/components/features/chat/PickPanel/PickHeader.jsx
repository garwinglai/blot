"use client";

import { ArrowPathIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/16/solid";

const plural = (n) => `${n} ad${n === 1 ? "" : "s"}`;

/**
 * The picker's title row: the toggle that folds the list away, and "Generate more".
 *
 * A long menu takes half the screen, and the owner may want to scroll back and reread the
 * chat before choosing. Folded, the title and count stay, and so do the buttons.
 *
 * ⚠️ "GENERATE MORE" SITS TOP RIGHT, SEPARATE FROM THE TOGGLE. Owner call 2026-09-29: it was a
 * text link under the list and easy to miss. It is its own button (a button inside the toggle
 * would be a button inside a button), in the plum accent so it reads as an action.
 */
export default function PickHeader({ title = null, count, max, over, open, onToggle, listId, more = null, onMore = null, busy = false, loading = false }) {
  return (
    <div className="flex items-center gap-2 pr-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={listId}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-tl-xl pl-4 pr-1 pt-3 pb-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
      >
        <ChevronDownIcon aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate transition-transform duration-[240ms] ease-out motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} />
        <span className="truncate text-[14px] font-semibold text-ink">{title || "Pick the ads to run"}</span>
        <span className={`shrink-0 text-[12px] tabular-nums ${over ? "text-apricot-deep" : "text-slate"}`}>
          {max ? `${count} of ${plural(max)}` : `${count} picked`}
        </span>
        <span className="sr-only">{open ? ", hide the list" : ", show the list"}</span>
      </button>
      {more && onMore && (
        <button
          type="button"
          onClick={onMore}
          disabled={busy || loading}
          aria-busy={loading}
          className={`mt-1 flex shrink-0 items-center gap-1 rounded-lg bg-plum/10 px-2.5 py-1 text-[12px] font-semibold text-plum transition-colors hover:bg-plum/15 disabled:cursor-default ${loading ? "" : "disabled:opacity-40"}`}
        >
          {loading
            ? <ArrowPathIcon aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            : <PlusIcon aria-hidden="true" className="h-3.5 w-3.5" />}
          {loading ? "Generating..." : "Generate more"}
        </button>
      )}
    </div>
  );
}
