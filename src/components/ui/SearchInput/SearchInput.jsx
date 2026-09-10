"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

/**
 * Search input with magnifying glass icon
 * @param {string} value - Current search value
 * @param {function} onChange - Change handler (receives value, not event)
 * @param {string} placeholder - Placeholder text
 * @param {string} className - Additional classes for the wrapper
 * @param {string} size - "sm" | "md" (default: "md")
 */
export default function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
  size = "md",
  autoFocus = false,
}) {
  // Shared control heights — a search box sits in a row with filters and
  // buttons, and 40 next to 36 next to 32 read as three rows. See controlStyles.
  const sizes = {
    sm: "h-8 pl-8 pr-3 text-[13px]",
    md: "h-9 pl-9 pr-3 text-sm",
  };

  const iconSizes = {
    sm: "w-4 h-4 left-2.5",
    md: "w-4 h-4 left-3",
  };

  return (
    <div className={`relative ${className}`}>
      <MagnifyingGlassIcon
        className={`absolute top-1/2 -translate-y-1/2 text-slate ${iconSizes[size]}`}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={`w-full rounded-lg border border-slate/15 bg-transparent text-ink placeholder:text-slate outline-none hover:border-ink/40 focus:border-ink transition-colors ${sizes[size]}`}
      />
    </div>
  );
}
