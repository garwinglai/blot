"use client";

import { createPortal } from "react-dom";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import { placement } from "@/components/ui/SelectPopover/placement";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";

/**
 * One filter in the Ad Library's toolbar.
 *
 * ⚠️ IT IS THE SAME HEIGHT AS THE SEARCH BOX, DELIBERATELY. These were drawn
 * smaller on the theory that a filter is a lesser decision than a search — and
 * on screen that read as two rows of chrome sharing one line, a tall field with
 * three little pills floating beside it. They sit in a row, so they match the
 * row: h-[38px], the same border and radius as the field.
 *
 * ⚠️ PORTALLED, LIKE EVERY OTHER POPOVER IN A PANEL. These sit inside two
 * clipping ancestors — the same case that lost half its rows before SelectPopover
 * was portalled — so it reuses that placement maths and its anchoring hook, which
 * is also what closes them when the tab is hidden.
 *
 * ⚠️ `note` IS FOR A FILTER THAT SPENDS MONEY. Status re-runs the search against
 * the provider; format and running time only sift what is already loaded. A row
 * of controls that look identical must say which one is not.
 */
export default function FilterSelect({ label, value, options, onChange, note = null }) {
  const { open, setOpen, rect, anchorRef, floatRef } = useAnchoredPopover();
  const selected = options.find((o) => o.key === value) || options[0];

  return (
    <div className="relative inline-block" ref={anchorRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className={`inline-flex h-[38px] items-center gap-1.5 rounded-md border bg-paper px-3 text-sm text-ink transition-colors ${
          open ? "border-plum" : "border-silver hover:border-slate/40"
        }`}
      >
        {selected?.label}
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-slate" />
      </button>

      {open && rect && createPortal((
        <div
          ref={floatRef}
          role="listbox"
          aria-label={label}
          style={placement(rect, { compact: true, vw: window.innerWidth, vh: window.innerHeight })}
          className="fixed z-[100] flex flex-col overflow-hidden rounded-lg border border-silver bg-paper shadow-lg"
        >
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {options.map((o) => {
              const active = o.key === value;
              return (
                <button
                  key={o.key}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(o.key); setOpen(false); }}
                  className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left transition-colors ${
                    active ? "bg-plum/5" : "hover:bg-slate/5"
                  }`}
                >
                  <span className="min-w-0 flex-1 whitespace-nowrap text-[12.5px] font-medium text-ink">
                    {o.label}
                  </span>
                  {/* The size of a filter, before it is worth clicking. */}
                  {o.count != null && <span className="shrink-0 text-[11px] text-slate">{o.count}</span>}
                  {active && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-plum" />}
                </button>
              );
            })}
          </div>
          {note && (
            <p className="shrink-0 border-t border-silver bg-paper px-2.5 py-1.5 text-[11px] leading-relaxed text-slate">
              {note}
            </p>
          )}
        </div>
      ), document.body)}
    </div>
  );
}
