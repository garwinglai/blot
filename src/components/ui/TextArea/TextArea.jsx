"use client";

import { useRef, useLayoutEffect, useId } from "react";
import { useFieldsReadOnly } from "../ReadOnlyFields";

/**
 * ⚠️ The label is bound by id, not by position, same as ui/Input, kept in step
 * deliberately: two primitives that look the same on screen must not behave
 * differently to assistive tech.
 *
 * @param {string} label
 * @param {string} error
 * @param {string} className
 * @param {string} [id] - override the generated id. Rarely needed.
 * @param {number} rows - Default height in rows (default: 3)
 * @param {boolean} autoGrow - Resize height to fit content as user types
 * @param {boolean} resizable - Let the user drag the bottom-right corner to make
 *   the box taller. Vertical only: these sit in fixed-width columns, so a wider
 *   box would spill over its neighbour. Ignored when autoGrow owns the height.
 */
export default function TextArea({
  label,
  error,
  invalid = false,
  className = "",
  id,
  rows = 3,
  autoGrow = false,
  resizable = false,
  value,
  ...props
}) {
  const ref = useRef(null);
  const fieldsReadOnly = useFieldsReadOnly();
  const showInvalid = !!error || invalid;

  // Called unconditionally, applied only when there is a label to bind to, so
  // the call sites that pass none render exactly what they rendered before.
  // See the fuller note in ui/Input.
  const generatedId = useId();
  const fieldId = label ? id || generatedId : id;
  const errorId = error ? `${fieldId || generatedId}-error` : undefined;

  useLayoutEffect(() => {
    if (!autoGrow) return;
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, autoGrow]);

  const sizing = autoGrow
    ? "resize-none overflow-hidden"
    : resizable
      ? "resize-y"
      : "resize-none";

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-medium text-slate mb-1">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        value={value}
        // Colour alone was the whole error signal. See ui/Input.
        aria-invalid={showInvalid || undefined}
        aria-describedby={errorId}
        /* ⚠️ Shows and selects, refuses the edit, see ReadOnlyFields. A
           caller's own `readOnly` still wins. */
        readOnly={props.readOnly ?? fieldsReadOnly}
        className={`w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed ${sizing} ${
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
