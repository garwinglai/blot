"use client";

import { ChevronDownIcon } from "@heroicons/react/16/solid";

const plural = (n) => `${n} ad${n === 1 ? "" : "s"}`;

/**
 * The picker's title row, and the toggle that folds the list away.
 *
 * A long menu takes half the screen, and the owner may want to scroll back and reread the
 * buyer or the budget line before choosing. Folded, the title and count stay, and so does
 * Run, so agreeing never needs the list open.
 */
export default function PickHeader({ count, max, over, open, onToggle, listId }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={listId}
      className="flex w-full items-center justify-between gap-3 rounded-t-xl px-4 pt-3 pb-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
    >
      <span className="flex items-center gap-2 text-[14px] font-semibold text-ink">
        <ChevronDownIcon aria-hidden="true" className={`h-4 w-4 text-slate transition-transform duration-[240ms] ease-out motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} />
        Pick the ads to run
        <span className="sr-only">{open ? ", hide the list" : ", show the list"}</span>
      </span>
      <span className={`text-[12px] tabular-nums ${over ? "text-apricot-deep" : "text-slate"}`}>
        {max ? `${count} of ${plural(max)} your budget reads` : `${count} picked`}
      </span>
    </button>
  );
}
