"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { FILTER_TRIGGER, FILTER_SIZES, FILTER_ICON } from "@/components/ui";

const PRESETS = [
  { id: "maximum", label: "All Time" },
  { id: "last_7d", label: "Last 7 Days" },
  { id: "last_14d", label: "Last 14 Days" },
  { id: "last_30d", label: "Last 30 Days" },
  { id: "last_90d", label: "Last 90 Days" },
  { id: "this_month", label: "This Month" },
  { id: "last_month", label: "Last Month" },
  { id: "this_year", label: "This Year" },
  { id: "custom", label: "Custom Range" },
];

const MENU_WIDTH = 200;

export default function DatePresetFilter({ value, onChange, startDate }) {
  const [isOpen, setIsOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [menuPos, setMenuPos] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selectedPreset = PRESETS.find((p) => p.id === value) || PRESETS[0];

  // "All Time" pulls from the campaign's first day of delivery, so anchor it to
  // the start date — Meta only retains insights ~37 months back, but for a live
  // campaign the start date is how far back its data actually goes.
  const sinceLabel = startDate ? `Since ${formatFullDate(startDate)}` : null;

  // The menu renders in a portal (below) so the campaign panel's overflow-hidden
  // can't clip it. Fixed positioning means we anchor it to the trigger's
  // viewport rect — right-aligned so it never spills past the panel edge, and
  // clamped to the viewport left.
  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setMenuPos({ top: r.bottom + 4, left: Math.max(8, r.right - MENU_WIDTH) });
  }, []);

  const toggleOpen = () => {
    if (!isOpen) updatePosition();
    setIsOpen((o) => !o);
  };

  const close = () => {
    setIsOpen(false);
    setShowCustom(false);
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (
        !triggerRef.current?.contains(e.target) &&
        !menuRef.current?.contains(e.target)
      ) {
        close();
      }
    };
    // Capture phase catches scrolls inside the nested panel containers, not just
    // the window, so the menu tracks the trigger as the panel scrolls.
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [isOpen, updatePosition]);

  const handleSelect = (preset) => {
    if (preset.id === "custom") {
      setShowCustom(true);
    } else {
      onChange(preset.id);
      close();
    }
  };

  const handleCustomApply = () => {
    if (customStart && customEnd) {
      onChange({ start: customStart, end: customEnd });
      close();
    }
  };

  const displayLabel = typeof value === "object"
    ? `${formatDate(value.start)} - ${formatDate(value.end)}`
    : selectedPreset.label;

  const menu = isOpen && menuPos
    ? createPortal(
        <div
          ref={menuRef}
          style={{ position: "fixed", top: menuPos.top, left: menuPos.left, width: MENU_WIDTH }}
          className="z-[200] bg-paper border border-slate/20 rounded-lg shadow-lg overflow-hidden"
        >
          {!showCustom ? (
            <div className="py-1">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => handleSelect(preset)}
                  className={`w-full px-4 py-2 text-left text-sm hover:bg-slate/5 transition-colors ${
                    value === preset.id ? "text-plum font-medium" : "text-ink"
                  }`}
                >
                  <span className="flex flex-col">
                    <span>{preset.label}</span>
                    {preset.id === "maximum" && sinceLabel && (
                      <span className="text-xs font-normal text-slate/60">{sinceLabel}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-xs text-slate mb-1">Start Date</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate/20 rounded-lg focus:outline-none focus:border-plum"
                />
              </div>
              <div>
                <label className="block text-xs text-slate mb-1">End Date</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate/20 rounded-lg focus:outline-none focus:border-plum"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setShowCustom(false)}
                  className="flex-1 px-3 py-1.5 text-sm text-slate hover:text-ink"
                >
                  Back
                </button>
                <button
                  onClick={handleCustomApply}
                  disabled={!customStart || !customEnd}
                  className="flex-1 px-3 py-1.5 text-sm bg-plum text-white rounded-lg hover:bg-plum/90 disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>,
        document.body
      )
    : null;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        onClick={toggleOpen}
        // Same control as the trend chart's granularity and metric dropdowns —
        // see FILTER_TRIGGER. It used to be a slate-tinted borderless button
        // with a calendar glyph and a rotating chevron, sitting a few pixels
        // from two silver-filled bordered selects doing the identical job. The
        // calendar went with it: "All Time" and "Last 7 Days" already say they
        // are dates, and none of the filters beside it carries a leading icon.
        className={`relative ${FILTER_TRIGGER} ${FILTER_SIZES.md} whitespace-nowrap`}
      >
        {displayLabel}
        <ChevronUpDownIcon className={`absolute top-1/2 -translate-y-1/2 text-slate pointer-events-none ${FILTER_ICON.md}`} />
      </button>
      {menu}
    </div>
  );
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatFullDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
