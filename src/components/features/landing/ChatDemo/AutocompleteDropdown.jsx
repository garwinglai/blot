"use client";

/**
 * Autocomplete dropdown for chat demo
 * Used by both animation mode and user typing mode
 * Supports @ (assets) and / (integrations) with different styling
 */
export default function AutocompleteDropdown({
  options,
  highlightedIndex = -1,
  triggerChar,
  showMoreOption = false,
  position,
  onSelect,
  onClickMore,
  className = "",
}) {
  if (position === null) return null;


  return (
    <div
      className={`absolute top-12 bg-silver border border-slate rounded-none shadow-lg py-0.5 w-48 z-20 ${className}`}
      style={{ left: `${position}px` }}
    >
      {options.map((option, index) => (
        <div
          key={option}
          onMouseDown={
            onSelect
              ? (e) => {
                  e.preventDefault();
                  onSelect(option);
                }
              : undefined
          }
          className={`px-2 py-1 text-xs cursor-pointer transition-colors border-b border-slate/30 last:border-b-0 ${
            highlightedIndex === index ? "bg-slate/20" : "hover:bg-slate/10"
          }`}
        >
          <span
            className={highlightedIndex === index ? "text-plum" : "text-ink"}
          >
            {triggerChar}
            {option}
          </span>
        </div>
      ))}
      {showMoreOption && (
        <div
          onMouseDown={
            onClickMore
              ? (e) => {
                  e.preventDefault();
                  onClickMore();
                }
              : undefined
          }
          className={`px-2 py-1 text-xs text-slate border-t border-slate/30 ${
            onClickMore ? "cursor-pointer hover:bg-slate/10" : ""
          }`}
        >
          Click to see more...
        </div>
      )}
    </div>
  );
}
