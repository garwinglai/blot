"use client";

import { createPortal } from "react-dom";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { placement } from "@/components/ui/SelectPopover/placement";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";
import { AD_LIBRARY_GROUPS, activeFilterCount } from "@/lib/ads/research/adLibraryFilters";

/**
 * Meta's own Ad Library filters, in the panel's top-right corner.
 *
 * ⚠️ Only filters the provider actually honours are here. Meta's public library
 * also offers language and platform, but sending those to our provider returns
 * the same result set, and a control that silently does nothing makes the owner
 * believe the grid was filtered. See lib/ads/research/adLibraryFilters.js.
 *
 * These are search terms, not view controls: changing one runs a new search, and
 * the footer copy says so.
 *
 * Portalled, like every other popover in a panel, because it sits inside two
 * clipping ancestors. Uses SelectPopover's placement and anchoring hook.
 */
export default function AdLibraryFilters({ value, onChange, disabled }) {
  const { open, setOpen, rect, anchorRef, floatRef } = useAnchoredPopover();

  const changed = activeFilterCount(value);

  return (
    <div className="relative inline-block" ref={anchorRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium transition-colors disabled:opacity-40 ${
          changed ? "bg-ink text-paper" : "text-slate hover:bg-slate/10 hover:text-ink"
        }`}
      >
        <AdjustmentsHorizontalIcon className="h-4 w-4" />
        Country
        {/* The count is the only thing on screen that says a search was narrowed,
            so a grid that came back short has a reason attached to it. */}
        {changed > 0 && <span className="text-paper/70">{changed}</span>}
      </button>

      {open && rect && createPortal((
        <div
          ref={floatRef}
          role="dialog"
          aria-label="Ad Library filters"
          style={placement(rect, { compact: true, vw: window.innerWidth, vh: window.innerHeight })}
          className="fixed z-[100] flex flex-col overflow-hidden rounded-lg border border-silver bg-paper shadow-lg"
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {AD_LIBRARY_GROUPS.map((group) => (
              <fieldset key={group.key} className="mb-3 last:mb-0">
                <legend className="mb-1.5 text-[11.5px] font-medium text-slate">{group.label}</legend>
                <div className="flex flex-wrap gap-1">
                  {group.options.map((o) => {
                    const active = value[group.key] === o.key;
                    return (
                      <button
                        key={o.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ ...value, [group.key]: o.key })}
                        className={`rounded-md px-2 py-1 text-[12px] font-medium transition-colors ${
                          active ? "bg-ink text-paper" : "text-slate hover:bg-slate/10 hover:text-ink"
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <p className="shrink-0 border-t border-silver bg-paper px-3 py-2 text-[11px] leading-relaxed text-slate">
            Changing a filter runs a new search.
          </p>
        </div>
      ), document.body)}
    </div>
  );
}
