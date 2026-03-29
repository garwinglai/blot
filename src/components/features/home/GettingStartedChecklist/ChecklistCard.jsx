"use client";

import { CheckCircleIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";

export default function ChecklistCard({ items, completedCount, onItemClick, onCollapse, onDismiss }) {
  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <button type="button" onClick={onCollapse} className="flex items-center gap-1 text-sm font-medium text-ink">
          Getting Started
          <ChevronUpIcon className="w-3 h-3 text-slate" />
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
