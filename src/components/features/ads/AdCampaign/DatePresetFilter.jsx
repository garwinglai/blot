"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon, CalendarIcon } from "@heroicons/react/24/outline";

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

export default function DatePresetFilter({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const dropdownRef = useRef(null);

  const selectedPreset = PRESETS.find((p) => p.id === value) || PRESETS[0];

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
        setShowCustom(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (preset) => {
    if (preset.id === "custom") {
      setShowCustom(true);
    } else {
      onChange(preset.id);
      setIsOpen(false);
      setShowCustom(false);
    }
  };

  const handleCustomApply = () => {
    if (customStart && customEnd) {
      onChange({ start: customStart, end: customEnd });
      setIsOpen(false);
      setShowCustom(false);
    }
  };

  const displayLabel = typeof value === "object" 
    ? `${formatDate(value.start)} - ${formatDate(value.end)}`
    : selectedPreset.label;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 text-sm text-slate hover:text-ink bg-slate/5 hover:bg-slate/10 rounded-lg transition-colors"
      >
        <CalendarIcon className="w-4 h-4" />
        <span>{displayLabel}</span>
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 bg-paper border border-slate/20 rounded-lg shadow-lg z-50 overflow-hidden min-w-[180px]">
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
                  {preset.label}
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
        </div>
      )}
    </div>
  );
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
