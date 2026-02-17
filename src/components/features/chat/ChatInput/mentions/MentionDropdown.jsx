"use client";

import { motion } from "motion/react";

export default function MentionDropdown({
  options,
  highlightedIndex,
  triggerType,
  onSelect,
  onShowMore,
  onHighlightIndex,
  hasMore = false,
  leftOffset = 0,
}) {
  if (!options?.length) return null;

  const triggerChar = triggerType === 'asset' ? '@' : triggerType === 'aspect' ? '#' : triggerType === 'layout' ? '~' : '/';

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.15 }}
      className="absolute top-7 w-48 bg-silver border border-slate rounded-none shadow-lg py-0.5 z-[100]"
      style={{ left: `${leftOffset}px` }}
    >
      {options.map((option, index) => {
        const isHighlighted = highlightedIndex >= 0 && index === highlightedIndex;
        const showThumb = option.isImage && option.url;
        return (
          <button
            type="button"
            key={option.id}
            onClick={() => onSelect(option)}
            onMouseEnter={() => onHighlightIndex?.(index)}
            className={`flex items-center w-full px-2 py-1 text-left text-xs transition-colors border-b border-slate/30 last:border-b-0 ${
              isHighlighted ? 'bg-slate/20' : 'hover:bg-slate/10'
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
    </motion.div>
  );
}
