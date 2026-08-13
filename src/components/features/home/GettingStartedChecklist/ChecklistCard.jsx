"use client";

import { CheckCircleIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";

export default function ChecklistCard({ items, completedCount, onItemClick, onCollapse, onDismiss, onSeeMore }) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 mb-3">
        <button type="button" onClick={onCollapse} className="flex items-center gap-1 text-sm font-medium text-ink">
          Getting started
          <ChevronUpIcon className="w-3 h-3 text-slate" />
        </button>
        {/* Reopens the welcome tour, which is the long-form version of this
            list. It reopens, it does NOT restart: the ticks below and the
            ticks there read the same checklist, so whatever is done stays
            done. (The dev-only "Reset welcome" button is the one that clears
            flags — this must never do that.) */}
        <button
          type="button"
          onClick={onSeeMore}
          className="shrink-0 text-xs text-plum hover:text-plum/70 transition-colors"
        >
          See more
        </button>
      </div>

      <div className="h-1 rounded-full bg-slate/10 mb-3">
        <div className="h-1 rounded-full bg-plum transition-all duration-500" style={{ width: `${(completedCount / items.length) * 100}%` }} />
      </div>

      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onItemClick(item)}
            disabled={item.completed || !item.action}
            className="flex items-center gap-2.5 text-left text-sm group disabled:cursor-default"
          >
            {item.completed ? (
              <CheckCircleSolid className="w-4.5 h-4.5 text-plum shrink-0" />
            ) : (
              <CheckCircleIcon className="w-4.5 h-4.5 text-slate/40 shrink-0 group-hover:text-slate/60 transition-colors" />
            )}
            <span className={item.completed ? "text-slate line-through" : "text-ink group-hover:text-plum transition-colors"}>
              {item.label}
            </span>
          </button>
        ))}
      </div>

      <div className="flex justify-end mt-3">
        <button type="button" onClick={onDismiss} className="text-xs text-slate hover:text-ink transition-colors">
          Hide forever
        </button>
      </div>
    </>
  );
}
