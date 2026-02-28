"use client";

import { ChevronLeftIcon } from "@heroicons/react/24/outline";

export default function CollapsedThumbnailStrip({ images, focusedId, onFocusImage, onExpand, getDisplayName }) {
  return (
    <div className="flex flex-col items-center gap-3 py-3 px-2 h-full overflow-y-auto">
      {images.map((img) => (
        <button
          key={img.id}
          type="button"
          onClick={() => onFocusImage(img.id)}
          className="shrink-0 flex flex-col items-center gap-1 transition-colors"
        >
          <div
            className={`w-16 h-16 rounded-lg overflow-hidden transition-all ${
              focusedId === img.id
                ? "ring-2 ring-plum opacity-100"
                : "opacity-70 hover:opacity-100"
            }`}
          >
            <img src={img.url} alt={getDisplayName(img)} className="w-full h-full object-cover" />
          </div>
          <span className="text-[10px] text-ink/70 font-medium text-center line-clamp-1 max-w-16">
            {getDisplayName(img)}
          </span>
        </button>
      ))}
      <button
        type="button"
        onClick={onExpand}
        className="mt-auto shrink-0 p-2 rounded-lg bg-slate/10 hover:bg-slate/20 text-ink/60 hover:text-ink transition-colors"
        aria-label="Expand panel"
      >
        <ChevronLeftIcon className="w-5 h-5" />
      </button>
    </div>
  );
}
