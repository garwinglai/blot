"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * Horizontal strip of every version: images the user added + each AI edit. Click
 * a thumbnail to make it the active image (the one AI works on); the X on hover
 * removes it. The row scrolls horizontally — a vertical wheel/trackpad gesture
 * over it scrolls it sideways.
 */
export default function HistoryStrip({ history, currentId, onSelect, onRemove }) {
  const handleWheel = (e) => {
    if (e.deltaY === 0) return;
    e.currentTarget.scrollLeft += e.deltaY;
  };

  return (
    <div
      onWheel={handleWheel}
      className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto pb-1"
    >
      {history.map((entry) => {
        const active = entry.id === currentId;
        return (
          <div key={entry.id} className="relative shrink-0 group/thumb">
            <button
              type="button"
              onClick={() => onSelect(entry)}
              title={entry.label}
              className={`block w-14 h-14 rounded-lg overflow-hidden border-2 transition-colors ${
                active ? "border-plum" : "border-transparent hover:border-slate/30"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={entry.url} alt={entry.label} className="w-full h-full object-cover" />
            </button>
            <button
              type="button"
              onClick={() => onRemove(entry)}
              aria-label="Remove image"
              className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-coal/80 text-cream flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity hover:bg-coal"
            >
              <XMarkIcon className="w-3 h-3" strokeWidth={2.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
