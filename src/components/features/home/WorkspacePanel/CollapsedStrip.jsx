"use client";

import { useRef, useState, useCallback } from "react";
import { ChevronDownIcon, ChevronUpIcon, ChevronLeftIcon, DocumentTextIcon } from "@heroicons/react/24/outline";

const MAX_VISIBLE = 7;
// 7 × 64px (h-16) + 6 × 8px (gap-2) = 496px
const MAX_HEIGHT = MAX_VISIBLE * 64 + (MAX_VISIBLE - 1) * 8;

function startDrag(e, img) {
  e.dataTransfer.setData("application/json", JSON.stringify({ id: img.id, url: img.url, name: img.name, source: "workspace" }));
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("text/plain", img.name || "Image");
}

export default function CollapsedStrip({ images, focusedId, onFocusImage, onExpand, hasPlan, onViewPlan }) {
  const hasImages = images.length > 0;
  const showArrow = images.length > MAX_VISIBLE;
  const listRef = useRef(null);
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(false);

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setAtTop(el.scrollTop <= 4);
    setAtBottom(el.scrollTop + el.clientHeight >= el.scrollHeight - 4);
  }, []);

  return (
    <div className="flex flex-col items-center gap-2 py-3 px-2">
      {hasPlan && (
        <button
          type="button"
          onClick={onViewPlan}
          className="shrink-0 flex flex-col items-center gap-1 group"
        >
          <span className="text-[10px] text-slate font-medium group-hover:text-ink transition-colors">Plan</span>
          <div className="w-16 h-16 rounded-lg bg-slate/5 flex items-center justify-center group-hover:bg-slate/10 transition-colors">
            <DocumentTextIcon className="w-5 h-5 text-slate group-hover:text-plum transition-colors" />
          </div>
        </button>
      )}

      {hasPlan && hasImages && <hr className="w-10 border-slate/10" />}

      {hasImages && (
        <>
          <span className="text-[10px] text-slate font-medium">Images</span>

          {showArrow && !atTop && (
            <ChevronUpIcon className="w-4 h-4 text-slate/50 animate-bounce" />
          )}

          <div
            ref={listRef}
            onScroll={handleScroll}
            style={{ maxHeight: `${MAX_HEIGHT}px` }}
            className="flex flex-col items-center gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {images.map((img) => (
              <button
                key={img.id}
                type="button"
                draggable
                onDragStart={(e) => startDrag(e, img)}
                onClick={() => onFocusImage(img.id)}
                className="shrink-0 group cursor-grab active:cursor-grabbing"
              >
                <div
                  className={`w-16 h-16 rounded-lg overflow-hidden transition-all ${
                    focusedId === img.id
                      ? "ring-1.5 ring-plum opacity-100"
                      : "opacity-60 group-hover:opacity-100 group-hover:ring-1 group-hover:ring-slate/20"
                  }`}
                >
                  <img src={img.url} alt={img.name || "Image"} className="w-full h-full object-cover" />
                </div>
              </button>
            ))}
          </div>

          {showArrow && !atBottom && (
            <ChevronDownIcon className="w-4 h-4 text-slate/50 animate-bounce" />
          )}
        </>
      )}

      {hasImages && (
        <button
          type="button"
          onClick={onExpand}
          className="mt-auto shrink-0 p-1.5 rounded-md text-slate hover:text-ink transition-colors"
          aria-label="Expand panel"
        >
          <ChevronLeftIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
