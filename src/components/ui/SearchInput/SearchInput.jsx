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
  const sizes = {
    sm: "w-40 pl-8 pr-3 py-1 text-xs",
    md: "w-48 pl-9 pr-3 py-1.5 text-sm",
  };

  const iconSizes = {
    sm: "w-3.5 h-3.5 left-2.5",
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
        className={`rounded-lg text-ink placeholder:text-slate outline-none focus:border-slate transition-colors ${sizes[size]}`}
      />
    </div>
  );
}
