"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";

/**
 * Styled select dropdown for forms
 * @param {string} value - Current selected value
 * @param {function} onChange - Change handler (receives value, not event)
 * @param {Array} options - Array of { key, label } objects
 * @param {string} className - Additional classes
 * @param {string} size - "sm" | "md" (default: "md")
 */
export default function SelectDropdown({
  value,
  onChange,
  options = [],
  className = "",
  size = "md",
}) {
  const sizes = {
    sm: "pl-2.5 pr-7 py-1 text-xs",
    md: "pl-3 pr-8 py-1.5 text-sm",
  };

  const iconSizes = {
    sm: "w-3.5 h-3.5 right-1.5",
    md: "w-4 h-4 right-2",
  };

  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`appearance-none bg-silver/30 border border-silver/50 rounded-lg text-ink outline-none focus:border-slate hover:border-slate/70 transition-colors ${sizes[size]}`}
      >
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronUpDownIcon
        className={`absolute top-1/2 -translate-y-1/2 text-slate pointer-events-none ${iconSizes[size]}`}
      />
    </div>
  );
}
