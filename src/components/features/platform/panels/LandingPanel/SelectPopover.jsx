"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronUpDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";

/**
 * A dropdown that can show what it is offering.
 *
 * ⚠️ A NATIVE <select> CANNOT CARRY A PICTURE OR A REASON, which is why both of these controls read
 * as "two grey boxes with words in them". Choosing a product is choosing a set of economics, and
 * choosing an objective is choosing what Blot will judge the page against — neither is obvious from
 * a bare title. A thumbnail identifies the product at a glance, and one line under each objective
 * says what it is for, so the choice is legible before it is made rather than after.
 *
 * Shared by both, so they stay visually identical: one control that happens to have richer rows.
 *
 * ⚠️ `value === null` MEANS NOTHING IS CHOSEN, AND IT IS NOT THE SAME AS THE FIRST OPTION. This used
 * to fall back to `options[0]`, so the control opened already showing "Not for a specific product"
 * as though the owner had picked it. That made the step's tick meaningless — it could never be
 * earned by the default, but the default looked like an answer — and it quietly decided something on
 * their behalf. Unset renders a dash, and "no specific product" is a choice they can actually make.
 *
 * ⚠️ `sublabel` SITS UNDER THE LABEL, NOT BESIDE IT. Beside it, a fixed-width timestamp ate the
 * right end of every row and the labels truncated at the same place — eight past analyses all
 * reading "nomohaus.com/produc…", which identifies nothing. The label is the part that varies and
 * the part being chosen between, so it gets the whole width; the second line is smaller and quieter
 * because it only separates neighbours once the label has already narrowed the field.
 *
 * @param {Array} options — [{ key, label, sublabel?, media?, description? }]
 * @param {ReactNode} [footer] — an action under the list, e.g. "+ Add a product"
 * @param {string} [triggerLabel] — overrides the selected option's label in the trigger, for lists
 *   that are an ACTION rather than a stored value ("Past analyses (4)")
 * @param {boolean} [compact] — renders the trigger as inline text rather than a form field, so a
 *   header can use the same list without a full-width bordered control sitting in it. Its rows hold
 *   identifiers rather than names, so they take the smaller type: with a URL, more characters is
 *   worth more than bigger characters.
 */
export default function SelectPopover({
  value, onChange, options = [], ariaLabel, footer = null, triggerLabel = null, compact = false,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  // Stable, or the listener is torn down and re-attached on every render.
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);

  const selected = value === null || value === undefined
    ? null
    : options.find((o) => o.key === value) || null;

  return (
    <div className={compact ? "relative inline-block" : "relative"} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={
          compact
            ? "flex items-center gap-1 text-[12.5px] font-medium text-slate hover:text-ink transition-colors"
            : `w-full flex items-center gap-2 rounded-md border bg-paper pl-3 pr-8 h-[38px] text-left transition-colors ${
              open ? "border-plum" : "border-silver hover:border-slate/40"
            }`
        }
      >
        {!compact && selected?.media && (
          <img src={selected.media} alt="" className="w-5 h-5 rounded object-cover bg-slate/10 shrink-0" />
        )}
        <span
          className={
            compact
              ? ""
              : `min-w-0 flex-1 truncate text-sm ${selected ? "text-ink" : "text-slate"}`
          }
        >
          {triggerLabel ?? (selected ? selected.label : "—")}
        </span>
        <ChevronUpDownIcon
          className={
            compact
              ? "w-3.5 h-3.5 shrink-0"
              : "absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate pointer-events-none"
          }
        />
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-1 flex flex-col rounded-lg border border-silver bg-paper shadow-lg overflow-hidden ${
            // w-80 over w-72 for the same reason the type shrank: the panel never goes below 400px,
            // so the extra 32px is free and it is 5 more characters of URL.
            compact ? "left-0 w-80" : "w-full"
          }`}
        >
          {/*
            ⚠️ THE SCROLL BELONGS TO THE LIST, NOT TO THE WHOLE POPOVER. With the footer inside the
            scrolling box, "kept for 30 days" and "+ Add a product" sat below the last row and only
            appeared once you had scrolled to the bottom — so the retention promise was invisible on
            exactly the lists long enough to need it, and the one control that ADDS something was
            hidden behind everything already there. Both are about the list as a whole; they stay put
            while it moves.
          */}
          <div role="listbox" aria-label={ariaLabel} className="max-h-72 overflow-y-auto py-1">
            {options.map((o) => {
              const active = o.key === value;
              return (
                <button
                  key={o.key}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(o.key); setOpen(false); }}
                  className={`w-full flex items-start gap-2.5 px-2.5 py-2 text-left transition-colors ${
                    active ? "bg-plum/5" : "hover:bg-slate/5"
                  }`}
                >
                  {o.media ? (
                    <img src={o.media} alt="" className="w-8 h-8 rounded object-cover bg-slate/10 shrink-0 mt-px" />
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium text-ink ${compact ? "text-[12px]" : "text-[13px]"}`}>
                      {o.label}
                    </span>
                    {o.sublabel && <span className="block text-[11px] text-slate mt-0.5">{o.sublabel}</span>}
                    {o.description && (
                      <span className="block text-[11.5px] text-slate leading-snug mt-0.5">{o.description}</span>
                    )}
                  </span>
                  {active && <CheckIcon className="w-4 h-4 text-plum shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
          {footer && <div className="shrink-0 border-t border-silver bg-paper">{footer}</div>}
        </div>
      )}
    </div>
  );
}
