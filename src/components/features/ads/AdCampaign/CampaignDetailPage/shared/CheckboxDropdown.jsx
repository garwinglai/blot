"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { CheckIcon } from "@heroicons/react/24/solid";

const SIZES = {
  sm: "pl-2.5 pr-7 py-1 text-xs",
  md: "pl-3 pr-8 py-1.5 text-sm",
};

/**
 * Multi-select dropdown with checkboxes. Returns the selected keys in the
 * option order. `minOne` keeps at least one selected (a chart always needs a
 * line). Button shows the single label or "N selected".
 */
export default function CheckboxDropdown({ value = [], onChange, options = [], size = "sm", minOne = true, disableUnchecked = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const toggle = (key) => {
    const set = new Set(value);
    if (set.has(key)) {
      if (minOne && set.size === 1) return;
      set.delete(key);
    } else {
      set.add(key);
    }
    onChange(options.filter((o) => set.has(o.key)).map((o) => o.key));
  };

  const display = value.length === 1 ? options.find((o) => o.key === value[0])?.label : `${value.length} selected`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`relative appearance-none bg-silver/30 border border-silver/50 rounded-lg text-ink outline-none hover:border-slate/70 transition-colors ${SIZES[size]}`}
      >
        {display}
        <ChevronUpDownIcon className="absolute top-1/2 -translate-y-1/2 right-1.5 w-3.5 h-3.5 text-slate pointer-events-none" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 z-30 min-w-[160px] bg-paper border border-slate/20 rounded-lg shadow-lg py-1">
          {options.map((o) => {
            const checked = value.includes(o.key);
            // At the line cap, unchecked options are locked (you can still
            // uncheck to free a slot).
            const disabled = disableUnchecked && !checked;
            return (
              <button
                key={o.key}
                type="button"
                disabled={disabled}
                onClick={() => toggle(o.key)}
                className={`flex items-center gap-2 w-full px-3 py-1.5 text-left text-sm transition-colors ${
                  disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-slate/5"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-4 h-4 rounded border ${
                    checked ? "bg-plum border-plum" : "border-slate/30"
                  }`}
                >
                  {checked && <CheckIcon className="w-3 h-3 text-white" />}
                </span>
                <span className="text-ink">{o.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
