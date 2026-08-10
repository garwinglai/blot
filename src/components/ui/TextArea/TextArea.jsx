"use client";

import { useRef, useLayoutEffect } from "react";

/**
 * @param {string} label
 * @param {string} error
 * @param {string} className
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
  rows = 3,
  autoGrow = false,
  resizable = false,
  value,
  ...props
}) {
  const ref = useRef(null);
  const showInvalid = !!error || invalid;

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
      {label && <label className="block text-sm font-medium text-slate mb-1">{label}</label>}
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        className={`w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed ${sizing} ${
          showInvalid ? "border-apricot focus:ring-apricot" : ""
        } ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-sm text-apricot">{error}</p>}
    </div>
  );
}
