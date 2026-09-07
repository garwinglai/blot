"use client";

import { createPortal } from "react-dom";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { placement } from "@/components/ui/SelectPopover/placement";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";
import { AD_LIBRARY_GROUPS, activeFilterCount } from "@/lib/ads/research/adLibraryFilters";

/**
 * Meta's own Ad Library filters, in the panel's top-right corner.
 *
 * ⚠️ ONLY FILTERS THE PROVIDER ACTUALLY HONOURS ARE HERE, AND EACH ONE WAS
 * PROBED. Meta's public library offers language, platform and advertiser too;
 * sending those to our provider changes nothing at all — probed 2026-09-01 on
 * "protein powder", `languages=es` and `platform=INSTAGRAM` return the identical
 * result set, ad for ad. A control that silently does nothing is worse than no
 * control, because the owner then believes the grid was filtered. See
 * lib/ads/research/adLibraryFilters.js for what survived.
 *
 * ⚠️ THESE ARE SEARCH TERMS, NOT VIEW CONTROLS, WHICH IS WHY THEY ARE NOT BESIDE
 * THE CHIPS. The All/Video/Static chips over the grid narrow ads already paid
 * for and never hit the network. Changing anything here runs a new search. The
 * copy says so on the panel rather than leaving it to be discovered by the
 * result.
 *
 * ⚠️ PORTALLED, LIKE EVERY OTHER POPOVER IN A PANEL. It sits inside two clipping
 * ancestors, and this one is hard against the right edge — the exact case that
 * lost half its rows before SelectPopover was portalled. Same placement maths and
 * the same anchoring hook, so "closes when its tab is hidden" is answered once.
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
        {/* ⚠️ IT SAYS WHAT IT HOLDS. "Filters" was fair when this was three
            groups; with status and media type moved into the toolbar it is one
            list of countries, and a generic label over a specific list is the
            label being wrong rather than the list needing a tooltip. */}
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
