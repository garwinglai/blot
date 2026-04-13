"use client";

import { useState, useRef } from "react";
import { useClickOutside } from "@/hooks";

const BUSINESS_TYPES = [
  { value: "ecommerce", label: "E-commerce" },
  { value: "product", label: "Physical Product" },
  { value: "saas", label: "SaaS" },
  { value: "service", label: "Service" },
  { value: "restaurant", label: "Restaurant" },
  { value: "other", label: "Other" },
];

export default function BusinessTypeDropdown({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setIsOpen(false));

  const selected = BUSINESS_TYPES.find((t) => t.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm text-left focus:outline-none focus:ring-2 focus:ring-plum"
      >
        <span className={selected ? "text-ink" : "text-slate"}>
          {selected?.label || "Select business type..."}
        </span>
      </button>

      {isOpen && (
        <div className="absolute z-10 w-full mt-1 bg-paper border border-silver rounded-md shadow-lg max-h-60 overflow-auto">
          {BUSINESS_TYPES.map((type) => (
            <button
              key={type.value}
              type="button"
              onClick={() => {
                onChange(type.value);
                setIsOpen(false);
              }}
              className={`w-full px-3 py-2 text-left text-sm hover:bg-silver/30 ${
                value === type.value ? "bg-plum/10 text-plum" : "text-ink"
              }`}
            >
              {type.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
