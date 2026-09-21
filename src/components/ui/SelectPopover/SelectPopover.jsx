"use client";

import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronUpDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import { placement, centeredScrollTop } from "./placement";
import { useAnchoredPopover } from "./useAnchoredPopover";

/**
 * A dropdown that can show what it is offering.
 *
 * ⚠️ A native <select> cannot carry a picture or a reason, so a thumbnail
 * identifies a product at a glance and one line under each objective says what
 * it is for. Shared by both, so they stay visually identical: one control that
 * happens to have richer rows.
 *
 * ⚠️ `value === null` means nothing is chosen, and is not the same as the first
 * option. Falling back to `options[0]` would show an answer nobody picked,
 * making a step's tick meaningless (never earned, but always looking answered)
 * and deciding something on the owner's behalf. Unset renders a dash.
 *
 * `sublabel` sits under the label, not beside it, so the label (the part being
 * chosen between) gets the whole row width rather than truncating against a
 * fixed-width second column.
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
  const { open, setOpen, rect, anchorRef, floatRef } = useAnchoredPopover();
  const listRef = useRef(null);
  const selectedRef = useRef(null);

  const selected = value === null || value === undefined
    ? null
    : options.find((o) => o.key === value) || null;

  /**
   * Open on the current choice, not on the top of the list.
   *
   * ⚠️ Only visible on a LONG list, which is exactly where it matters: a list of
   * times opens showing the small hours while the chosen 7:00 AM sits below the
   * fold, so the control appears to have forgotten what it is set to and the
   * first thing anyone does is scroll to check. A short list scrolls by nothing
   * (the max() floors it at 0), so this is free for every other caller.
   *
   * ⚠️ scrollTop, NOT scrollIntoView. This list is a fixed portal over the page,
   * and scrollIntoView is entitled to scroll ancestors to satisfy itself — which
   * here means scrolling the page or the panel behind the popover. Setting the
   * list's own scrollTop can only ever move the list.
   */
  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const row = selectedRef.current;
    if (!list || !row) return;
    list.scrollTop = centeredScrollTop({
      rowTop: row.offsetTop,
      rowHeight: row.offsetHeight,
      listHeight: list.clientHeight,
      listScrollHeight: list.scrollHeight,
    });
  }, [open]);

  return (
    <div className={compact ? "relative inline-block" : "relative"} ref={anchorRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={
          compact
            ? "flex items-center gap-1 text-[12.5px] font-medium text-slate hover:text-ink transition-colors"
            : `w-full flex items-center gap-2 rounded-md border bg-paper pl-3 pr-8 h-9 text-left transition-colors ${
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

      {open && rect && createPortal((
        <div
          ref={floatRef}
          style={placement(rect, { compact, vw: window.innerWidth, vh: window.innerHeight })}
          className="fixed z-[100] flex flex-col rounded-lg border border-silver bg-paper shadow-lg overflow-hidden"
        >
          {/* ⚠️ The scroll belongs to the list, not to the whole popover, so the
              footer (e.g. "kept for 30 days", "+ Add a product") stays visible
              rather than requiring a scroll to the bottom to reach it. */}
          <div ref={listRef} role="listbox" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto py-1">
            {options.map((o) => {
              const active = o.key === value;
              return (
                <button
                  key={o.key}
                  ref={active ? selectedRef : undefined}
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
      ), document.body)}
    </div>
  );
}

