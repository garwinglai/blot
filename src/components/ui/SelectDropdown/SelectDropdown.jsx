"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { FILTER_TRIGGER, FILTER_SIZES, FILTER_ICON } from "../controlStyles";

/**
 * Styled select dropdown.
 *
 * ⚠️ A NATIVE `<select>` SIZES TO ITS CONTENT, which is right in a filter row and
 * wrong in a form. Left to itself it makes a column of fields each a different
 * width, all of them ending wherever their longest option happens to end. `fullWidth`
 * is how a form says "you are a field, match the fields above you" — it is opt-in
 * rather than the default so the filter rows this was built for are untouched.
 *
 * @param {string} value - Current selected value
 * @param {function} onChange - Change handler (receives value, not event)
 * @param {Array} options - Array of { key, label } objects
 * @param {boolean} fullWidth - Fill the container, for stacked form fields
 * @param {string} className - Additional classes, applied to the wrapper
 * @param {string} size - "sm" | "md" (default: "md")
 */
export default function SelectDropdown({
  value,
  onChange,
  options = [],
  fullWidth = false,
  className = "",
  size = "md",
  ...props
}) {
  // ⚠️ The wrapper's own display is left alone. It has always been a plain block and
  // existing filter rows lay themselves out around that; only the select's width is
  // opt-in here.
  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FILTER_TRIGGER} ${FILTER_SIZES[size]} ${fullWidth ? "w-full" : ""}`}
        {...props}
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
