"use client";

import { useState, useRef } from "react";
import { useClickOutside } from "@/hooks";
import { INDUSTRIES } from "@/data/brandOptions";

export default function IndustryDropdown({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);

  useClickOutside(ref, () => setIsOpen(false));

  const filtered = INDUSTRIES.filter((industry) =>
    industry.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm text-left focus:outline-none focus:ring-2 focus:ring-plum"
      >
        <span className={value ? "text-ink" : "text-slate"}>
          {value || "Select industry..."}
        </span>
      </button>

      {isOpen && (
        <div className="absolute z-10 w-full mt-1 bg-paper border border-silver rounded-md shadow-lg max-h-60 overflow-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full px-3 py-2 border-b border-silver text-sm focus:outline-none"
            autoFocus
          />
          {filtered.map((industry) => (
            <button
              key={industry}
              type="button"
              onClick={() => {
                onChange(industry);
                setIsOpen(false);
                setSearch("");
              }}
              className={`w-full px-3 py-2 text-left text-sm hover:bg-silver/30 ${
                value === industry ? "bg-plum/10 text-plum" : "text-ink"
              }`}
            >
              {industry}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
