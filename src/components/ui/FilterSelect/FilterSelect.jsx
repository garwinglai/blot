"use client";

import { createPortal } from "react-dom";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import { placement } from "../SelectPopover/placement";
import { useAnchoredPopover } from "../SelectPopover/useAnchoredPopover";

/**
 * One filter over a grid — a compact SelectPopover that sits in a toolbar row.
 * Shared across every grid of clickable ads (Ad Library, templates), so a
 * filter looks the same as every other panel dropdown rather than reading as a
 * native OS menu dropped into one panel.
 *
 * ⚠️ Portalled, like every other popover in a panel: these sit inside clipping
 * ancestors, so it reuses SelectPopover's placement maths and anchoring hook,
 * which also closes it when the tab is hidden.
 *
 * `size` exists because 38px was a decision about a neighbour, not about a
 * filter: the Ad Library's filters match the search box beside them. Where
 * there is no field in the row, "sm" fits a filter whose neighbours are words.
 *
 * `note` is for a filter that spends money, e.g. the Ad Library's status
 * filter re-running the search against the provider, unlike format or running
 * time which only sift what is already loaded.
 */

// Shared control heights, not this filter's own, so a filter next to a search
// box next to a button is one row of chrome. See controlStyles.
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
