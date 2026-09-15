"use client";

import { CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { labelForTarget } from "./eventTargets";

/**
 * The events the pixel records, one row each. The owner sees what there is to answer
 * first, and tapping a row opens that event's drawer to answer it.
 */
export default function EventList({ events, entries, locked, hidden, onOpen }) {
  return (
    <ul className="space-y-1.5 p-2" inert={hidden} aria-hidden={hidden || undefined}>
      {events.map((e) => {
        const answer = entries[e.name];
        return (
          <li key={e.name}>
            <button
              type="button"
              disabled={locked}
              onClick={(ev) => onOpen(e.name, ev.currentTarget)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-ink/10 px-3 py-2.5 text-left transition-colors hover:border-plum/40 hover:bg-plum/[0.04] disabled:cursor-default disabled:opacity-60 disabled:hover:border-ink/10 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/50"
            >
              {answer
                ? <CheckCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-sage" />
                : <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border border-ink/25" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px] text-ink">{e.name}</span>
                <span className="block text-[12px] text-slate">
                  {e.count} in 28 days
                  {answer ? ` · ${labelForTarget(answer)}` : ""}
                </span>
              </span>
              <ChevronRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-slate" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
