"use client";

import { createPortal } from "react-dom";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import { placement } from "../SelectPopover/placement";
import { useAnchoredPopover } from "../SelectPopover/useAnchoredPopover";

/**
 * One filter over a grid — a compact SelectPopover that sits in a toolbar row.
 *
 * ⚠️ IT LIVED IN ResearchPanel/ AND IS NOW SHARED, because the Ad Library is no
 * longer the only grid of clickable ads with a filter above it. The templates
 * panel needed the same control, and the alternative — a native <select> — is a
 * different visual language: an OS menu in a product where every other panel
 * dropdown is paper, silver, and a plum check. Two filters over two adjacent
 * walls of ads that do not look alike read as two different features.
 *
 * ⚠️ PORTALLED, LIKE EVERY OTHER POPOVER IN A PANEL. These sit inside two
 * clipping ancestors — the same case that lost half its rows before SelectPopover
 * was portalled — so it reuses that placement maths and its anchoring hook, which
 * is also what closes them when the tab is hidden.
 *
 * ⚠️ `size` EXISTS BECAUSE 38px WAS A DECISION ABOUT A NEIGHBOUR, NOT ABOUT A
 * FILTER. The Ad Library's filters are that tall to match the search box beside
 * them — a field a third taller than its filters reads as two rows of chrome
 * sharing one line. Where there is no field in the row, that height is just a
 * large control next to a line of body text, so "sm" is for a filter whose
 * neighbours are words.
 *
 * ⚠️ `note` IS FOR A FILTER THAT SPENDS MONEY. The Ad Library's status filter
 * re-runs the search against the provider; format and running time only sift what
 * is already loaded. A row of controls that look identical must say which one is
 * not.
 */

// ⚠️ THESE ARE THE SHARED CONTROL HEIGHTS, NOT THIS FILTER'S OWN. A filter next
// to a search box next to a button is one row of chrome, and it only reads as
// one row if all three are the same height. See controlStyles.
const TRIGGER_SIZES = {
  sm: "h-8 px-2.5 text-[13px]",
  md: "h-9 px-3 text-sm",
};

export default function FilterSelect({ label, value, options, onChange, note = null, size = "md" }) {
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
        className={`inline-flex items-center gap-1.5 rounded-md border bg-paper font-medium text-ink transition-colors ${
          TRIGGER_SIZES[size]
        } ${open ? "border-plum" : "border-silver hover:border-slate/40"}`}
      >
        <span className="truncate">{selected?.label}</span>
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
