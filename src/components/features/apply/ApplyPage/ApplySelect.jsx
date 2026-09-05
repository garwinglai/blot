"use client";

import { useId } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

/**
 * A select that matches the Input primitive, for the revenue band.
 *
 * ⚠️ IT IS NOT ui/SelectDropdown, AND THAT IS CHECKED RATHER THAN LAZY. That
 * component is built for filter bars: it wears FILTER_TRIGGER, which is a chip,
 * and it has no label, no error state and no empty option. Dropped between two
 * Input fields it reads as a control from a different form. The house rule is to
 * check components/ui before building a primitive, so: checked, wrong shape, and
 * the classes below are copied from Input on purpose so the two stay identical.
 *
 * ⚠️ A NATIVE <select>, NOT A LISTBOX. On a phone this opens the OS picker, which
 * is faster to use than anything we would build, works with the keyboard for
 * free, and cannot desync from the form state. This is a six-option field on a
 * conversion-critical form, which is the last place to spend design budget.
 */
export default function ApplySelect({ label, value, onChange, options, placeholder, error, id, ...props }) {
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
          // ⚠️ text-slate WHILE EMPTY, text-ink ONCE CHOSEN. A native select has
          // no placeholder, so the empty option renders in full-strength text and
          // looks answered when it is not, which is how somebody submits without
          // noticing they skipped it.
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
