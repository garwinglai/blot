"use client";

import { motion } from "motion/react";
import { PlusIcon } from "@heroicons/react/24/outline";

const EMPTY_LABELS = {
  product: "Add products",
  asset: "Add assets",
};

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

  if (isEmpty && !emptyLabel) return null;

  const triggerChar = triggerType === 'product' ? '@' : triggerType === 'asset' ? '#' : '/';

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.15 }}
      className="absolute top-7 w-48 bg-silver border border-slate rounded-none shadow-lg py-0.5 z-[100]"
      style={{ left: `${leftOffset}px` }}
    >
      {isEmpty ? (
        <button
          type="button"
          onClick={() => onAddNew?.(triggerType)}
          className="flex items-center gap-1.5 w-full px-2 py-1.5 text-left text-xs text-plum bg-plum/10 transition-colors"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{emptyLabel}</span>
        </button>
      ) : (
        <>
          {options.map((option, index) => {
            const isHighlighted = highlightedIndex >= 0 && index === highlightedIndex;
            const showThumb = (option.isImage || option.type === 'product') && option.url;
            return (
              <button
                type="button"
                key={option.id}
                onClick={() => onSelect(option)}
                onMouseEnter={() => onHighlightIndex?.(index)}
                className={`flex items-center w-full px-2 py-1 text-left text-xs transition-colors border-b border-slate/30 last:border-b-0 ${
                  isHighlighted ? 'bg-plum/15' : 'hover:bg-slate/10'
                }`}
              >
                <span className="flex-1 truncate">
                  <span className="text-ink">{triggerChar}</span>
                  <span className={isHighlighted ? 'text-plum' : 'text-ink'}>{option.label}</span>
                </span>
                {showThumb && (
                  <img
                    src={option.url}
                    alt=""
                    className="ml-2 w-6 h-6 rounded-sm object-cover flex-shrink-0 border border-slate/20"
                  />
                )}
              </button>
            );
          })}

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
              className={`flex items-center w-full px-2 py-1 text-left text-xs transition-colors ${
                highlightedIndex === options.length
                  ? 'bg-slate/20 text-plum'
                  : 'text-slate hover:bg-slate/10'
              }`}
            >
              Click to see more...
            </button>
          )}
        </>
      )}
    </motion.div>
  );
}
