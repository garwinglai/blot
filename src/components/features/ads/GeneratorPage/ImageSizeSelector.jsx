"use client";

import { useState, useRef, useCallback } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import { IMAGE_SIZES } from "@/services/fal";

const SIZE_OPTIONS = Object.entries(IMAGE_SIZES).map(([key, value]) => ({
  value: key,
  label: value.label,
}));

/**
 * Dropdown for selecting ad image size
 */
export default function ImageSizeSelector({ value, onChange, disabled }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const handleClose = useCallback(() => setIsOpen(false), []);
  useClickOutside(dropdownRef, handleClose, isOpen);

  const selectedLabel =
    SIZE_OPTIONS.find((opt) => opt.value === value)?.label || "Select size";

  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-slate">Size</span>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => !disabled && setIsOpen(!isOpen)}
          disabled={disabled}
          className="flex items-center gap-2 px-3 py-1.5 text-sm bg-white border border-charcoal/10 rounded-lg hover:border-violet transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-ink">{selectedLabel}</span>
          <ChevronDownIcon
            className={`w-4 h-4 text-slate transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </button>

        {isOpen && (
          <div className="absolute top-full mt-1 left-0 bg-white border border-charcoal/10 rounded-lg shadow-lg py-1 min-w-max z-50">
            {SIZE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 text-sm transition-colors ${
                  option.value === value
                    ? "bg-lavender/30 text-violet"
                    : "text-ink hover:bg-lavender/10"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
