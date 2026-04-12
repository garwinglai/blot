"use client";

import { useState } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

export const OBJECTIVES = [
  {
    key: "OUTCOME_SALES",
    label: "Sales",
    tooltip: "Optimizes for purchases on your website. Best when you have a product page ready to sell.",
  },
  {
    key: "OUTCOME_LEADS",
    label: "Leads",
    tooltip: "Collects contact info like emails or phone numbers. Good for services or high-ticket items.",
  },
  {
    key: "OUTCOME_TRAFFIC",
    label: "Traffic",
    tooltip: "Drives website visits. Useful for content or building an audience before selling.",
  },
  {
    key: "OUTCOME_AWARENESS",
    label: "Awareness",
    tooltip: "Reaches the most people possible. Best for new brands or product launches.",
  },
];

export default function ObjectiveSelector({ value, recommended, onChange }) {
  const [hoveredKey, setHoveredKey] = useState(null);

  return (
    <div className="flex flex-col gap-1 px-3 pb-2">
      {OBJECTIVES.map((opt) => {
        const isSelected = value === opt.key;
        const isRec = opt.key === recommended;

        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-left text-[13px] transition-colors
              ${isSelected ? "bg-ink text-paper" : "hover:bg-slate/5 text-ink"}`}
          >
            <span className="font-medium">{opt.label}</span>
            {isRec && (
              <span className={`text-[10px] ${isSelected ? "text-paper/60" : "text-plum"}`}>
                recommended
              </span>
            )}
            <div
              className="ml-auto relative"
              onMouseEnter={() => setHoveredKey(opt.key)}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <InformationCircleIcon
                className={`w-4 h-4 ${isSelected ? "text-paper/40" : "text-slate/30 hover:text-slate/50"}`}
              />
              {hoveredKey === opt.key && (
                <div className="absolute right-0 top-full mt-1.5 w-52 px-3 py-2 rounded-lg bg-ink text-paper text-[11px] leading-snug shadow-lg z-50 pointer-events-none">
                  {opt.tooltip}
                  {isRec && (
                    <p className="mt-1 text-paper/50">
                      Recommended because you're selling a product with a direct purchase link.
                    </p>
                  )}
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
