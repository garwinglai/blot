"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { FILTER_TRIGGER, FILTER_SIZES, FILTER_ICON } from "../controlStyles";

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
  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FILTER_TRIGGER} ${FILTER_SIZES[size]}`}
      >
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronUpDownIcon
        className={`absolute top-1/2 -translate-y-1/2 text-slate pointer-events-none ${FILTER_ICON[size]}`}
      />
    </div>
  );
}
