"use client";

import { useId } from "react";
import { useFieldsReadOnly } from "../ReadOnlyFields";

/**
 * ⚠️ "use client" because of useId. Costs nothing today (every caller is
 * already a client component), but stops a future Server Component from
 * picking this up and failing at build time on a hook it never asked for.
 * TextArea, the sibling primitive, does the same.
 *
 * The label is bound to the input by id, not merely positioned next to it, so
 * a screen reader announces it and clicking the label focuses the field.
 *
 * @param {string} [label]  visible label. Bound to the input by id.
 * @param {string} [error]  message under the field. Announced, see aria-describedby.
 * @param {string} [id]     override the generated id. Rarely needed.
 */
export default function Input({
  label,
  error,
  invalid = false,
  className = "",
  type = "text",
  id,
  ...props
}) {
  const showInvalid = !!error || invalid;

  /**
   * ⚠️ Called unconditionally (rules of hooks forbid `if (label) useId()`), but
   * only applied when there is a label to bind to, so a call site with no label
   * renders no id attribute at all.
   */
  const fieldsReadOnly = useFieldsReadOnly();
  const generatedId = useId();
  const inputId = label ? id || generatedId : id;
  const errorId = error ? `${inputId || generatedId}-error` : undefined;

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-slate mb-1">
          {label}
        </label>
      )}
      <input
        id={inputId}
        type={type}
        /* ⚠️ Inside a ReadOnlyFields subtree the field still shows and still
           selects, it just refuses the edit. An explicit `readOnly` prop from
           the caller wins. */
        readOnly={props.readOnly ?? fieldsReadOnly}
        // ⚠️ A red border alone is a colour-only error: invisible to a screen
        // reader and to anyone who cannot distinguish it. aria-invalid states
        // it, aria-describedby ties the message below to the field so it is
        // read out on focus.
        aria-invalid={showInvalid || undefined}
        aria-describedby={errorId}
        // ⚠️ h-9, not `py-2`. An explicit height is what stays aligned with a
        // 36px button or filter beside it when the text size changes. See
        // controlStyles.
        className={`w-full h-9 px-3 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed ${
          showInvalid ? "border-apricot focus:ring-apricot" : ""
        } ${fieldsReadOnly ? "cursor-default" : ""} ${className}`}
        {...props}
      />
      {error && (
        <p id={errorId} className="mt-1 text-sm text-apricot">
          {error}
        </p>
      )}
    </div>
  );
}
