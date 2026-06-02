"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  PlusIcon,
  PhotoIcon,
  FilmIcon,
  CubeIcon,
  EllipsisHorizontalIcon,
} from "@heroicons/react/24/outline";

const EMPTY_LABELS = {
  product: "Add products",
  asset: "Add assets",
};

const HEADER_LABELS = {
  product: "Products",
  asset: "Assets",
};

const ROW_LABELS = {
  product: "Product",
  asset: "Asset",
};

// Approximate height per row + chrome (header + border + padding). Used to
// estimate dropdown height BEFORE the dropdown actually renders so we can pick
// a direction up-front and avoid a visible flip on the first frame.
const ROW_HEIGHT_PX = 44;
const CHROME_HEIGHT_PX = 36;
const VIEWPORT_MARGIN_PX = 12;

export default function MentionDropdown({
  options,
  highlightedIndex,
  triggerType,
  onSelect,
  onShowMore,
  onHighlightIndex,
  onAddNew,
  hasMore = false,
  leftOffset = 0,
}) {
  const isEmpty = !options?.length;
  const emptyLabel = EMPTY_LABELS[triggerType];

  const containerRef = useRef(null);
  const [direction, setDirection] = useState("down");

  // Measure available space and flip the dropdown above the trigger when
  // there isn't enough room below. This matters in the active chat view —
  // the input sits near the bottom of the screen, so a 6-row dropdown
  // overflows below the viewport.
  //
  // Why aggressive: in active chat the input is fixed near the bottom, so
  // spaceBelow is always small. We flip up whenever above has more room
  // than below — even if below technically fits, opening over the chat
  // history is less disruptive than abutting the page edge.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const parent = el.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();
    const rowCount = options?.length || (isEmpty ? 1 : 0);
    const estimatedHeight = rowCount * ROW_HEIGHT_PX + CHROME_HEIGHT_PX + (hasMore ? ROW_HEIGHT_PX : 0);
    const spaceBelow = window.innerHeight - parentRect.bottom - VIEWPORT_MARGIN_PX;
    const spaceAbove = parentRect.top - VIEWPORT_MARGIN_PX;
    // Flip up if (a) below doesn't comfortably fit, or (b) we're in the
    // bottom half of the screen — typical of active chat where the input
    // is anchored to the page bottom.
    const inBottomHalf = parentRect.top > window.innerHeight / 2;
    if (spaceBelow < estimatedHeight || inBottomHalf) {
      if (spaceAbove >= estimatedHeight) setDirection("up");
      else if (spaceAbove > spaceBelow) setDirection("up");
      else setDirection("down");
    } else {
      setDirection("down");
    }
  }, [options?.length, hasMore, isEmpty]);

  if (isEmpty && !emptyLabel) return null;

  const positionClass = direction === "up" ? "bottom-7" : "top-7";
  const headerIcon = triggerType === "product" ? CubeIcon : PhotoIcon;
  // For assets the subtitle reflects the media kind (Image / Video); products
  // always read "Product".
  const rowLabelFor = (option) => {
    if (triggerType === "product") return ROW_LABELS.product;
    return option.isVideo ? "Video" : "Image";
  };
  const fallbackIconFor = (option) => {
    if (triggerType === "product") return CubeIcon;
    return option.isVideo ? FilmIcon : PhotoIcon;
  };

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: direction === "up" ? -4 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: direction === "up" ? -4 : 4 }}
      transition={{ duration: 0.15 }}
      className={`absolute ${positionClass} min-w-[240px] bg-coal border border-slate/30 rounded-lg overflow-hidden shadow-lg z-[100]`}
      style={{ left: `${leftOffset}px` }}
    >
      {isEmpty ? (
        <button
          type="button"
          onClick={() => onAddNew?.(triggerType)}
          className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left transition-colors hover:bg-slate/20"
        >
          <span className="flex items-center justify-center w-7 h-7 rounded-md bg-slate/20 shrink-0">
            <PlusIcon className="w-3.5 h-3.5 nav-glow-text" />
          </span>
          <span className="text-xs font-medium nav-glow-text">{emptyLabel}</span>
        </button>
      ) : (
        <>
          {(() => {
            const HeaderIcon = headerIcon;
            return (
              <div className="px-3 pt-2 pb-1 flex items-center gap-1.5">
                <HeaderIcon className="w-3.5 h-3.5 text-slate/40" />
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
                  {HEADER_LABELS[triggerType]}
                </span>
              </div>
            );
          })()}
          {hasMore && onShowMore && (
            <button
              type="button"
              onMouseEnter={() => onHighlightIndex?.(options.length)}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onShowMore();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onShowMore();
              }}
              className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors border-b border-slate/20 ${
                highlightedIndex === options.length ? "bg-slate/20" : "hover:bg-slate/20"
              }`}
            >
              <span className="flex items-center justify-center w-7 h-7 rounded-md bg-slate/20 shrink-0">
                <EllipsisHorizontalIcon className="w-3.5 h-3.5 text-slate/50" />
              </span>
              <span className="text-xs text-slate/70">See more</span>
            </button>
          )}
          {options.map((option, index) => {
            const isHighlighted = highlightedIndex >= 0 && index === highlightedIndex;
            const showThumb = (option.isImage || option.type === "product") && option.url;
            const RowIcon = fallbackIconFor(option);
            return (
              <button
                type="button"
                key={option.id}
                onClick={() => onSelect(option)}
                onMouseEnter={() => onHighlightIndex?.(index)}
                className={`flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors ${
                  isHighlighted ? "bg-slate/20" : "hover:bg-slate/20"
                }`}
              >
                {showThumb ? (
                  <img
                    src={option.url}
                    alt=""
                    className="w-7 h-7 rounded-md object-cover shrink-0 border border-slate/30"
                  />
                ) : (
                  <span className="flex items-center justify-center w-7 h-7 rounded-md bg-slate/20 shrink-0">
                    <RowIcon className="w-3.5 h-3.5 text-slate/50" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs leading-tight font-medium text-cream truncate">
                    {option.label}
                  </div>
                  <div className="text-[10px] text-slate/50 leading-tight mt-0.5 truncate">
                    {rowLabelFor(option)}
                  </div>
                </div>
              </button>
            );
          })}
        </>
      )}
    </motion.div>
  );
}
