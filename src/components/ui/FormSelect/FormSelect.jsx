"use client";

import { useId } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

/**
 * A labelled select that matches the Input primitive. Used by the giveaway form
 * (revenue band) and the done-for-you form (the onboarding survey questions).
 *
 * ⚠️ Not ui/SelectDropdown: that component is built for filter bars (a chip
 * trigger, no label, no error state, no empty option) and would read as a
 * control from a different form between two Input fields. The classes below
 * are copied from Input on purpose so the two stay identical.
 *
 * ⚠️ A native <select>, not a listbox. On a phone this opens the OS picker,
 * which is faster to use than anything we would build, works with the
 * keyboard for free, and cannot desync from the form state.
 */
export default function FormSelect({ label, value, onChange, options, placeholder, error, id, ...props }) {
  // Bound by id, exactly as ui/Input does it. Copying the classes from that
  // primitive without copying its label wiring would have made this the one
  // field on the form a screen reader could not name.
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = error ? `${selectId}-error` : undefined;

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selectId} className="mb-1 block text-sm font-medium text-slate">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          value={value}
          onChange={onChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          // ⚠️ text-slate while empty, text-ink once chosen. A native select has
          // no placeholder, so without this the empty option would render in
          // full-strength text and look answered when it is not.
          className={`w-full appearance-none rounded-md border bg-paper px-3 py-2 pr-9 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-plum disabled:cursor-not-allowed disabled:opacity-50 ${
            value ? "text-ink" : "text-slate"
          } ${error ? "border-apricot focus:ring-apricot" : "border-silver"}`}
          {...props}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value} className="text-ink">
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" />
      </div>
      {error && <p id={errorId} className="mt-1 text-sm text-apricot">{error}</p>}
    </div>
  );
}
