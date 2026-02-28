"use client";

import { ChevronRightIcon } from "@heroicons/react/24/outline";

export default function ExpandedImageView({ images, focusedImage, focusedId, onFocusImage, onCollapse, getDisplayName }) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-end px-3 pt-3 pb-1">
        <button
          type="button"
          onClick={onCollapse}
          className="p-2 rounded-lg bg-slate/10 hover:bg-slate/20 text-ink/60 hover:text-ink transition-colors"
          aria-label="Collapse panel"
        >
          <ChevronRightIcon className="w-5 h-5" />
        </button>
      </div>

      {focusedImage && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-2">
          <img
            src={focusedImage.url}
            alt={getDisplayName(focusedImage)}
            className="w-full h-auto rounded-lg"
          />
          <p className="text-sm text-ink/80 font-medium text-center mt-2 line-clamp-2">
            {getDisplayName(focusedImage)}
          </p>
        </div>
      )}

      <div className="shrink-0 border-t border-slate/15 p-3 overflow-y-auto">
        <div className="grid grid-cols-3 gap-2">
          {images.map((img) => (
            <button
              key={img.id}
              type="button"
              onClick={() => onFocusImage(img.id)}
              className="flex flex-col items-center gap-1 transition-colors"
            >
              <div
                className={`w-full aspect-square rounded-lg overflow-hidden transition-all ${
                  focusedId === img.id
                    ? "ring-2 ring-plum opacity-100"
                    : "opacity-70 hover:opacity-100"
                }`}
              >
                <img src={img.url} alt={getDisplayName(img)} className="w-full h-full object-cover" />
              </div>
              <span className="text-[10px] text-ink/70 font-medium text-center line-clamp-1 w-full">
                {getDisplayName(img)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
