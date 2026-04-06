"use client";

import { useState } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

export const OPTIMIZATION_EVENTS = {
  OUTCOME_SALES: [
    { key: "PURCHASE", label: "Purchase", tooltip: "Strongest signal. Meta finds people who actually buy." },
    { key: "ADD_TO_CART", label: "Add to Cart", tooltip: "Cheaper events give Meta more data. Good when budget is tight for purchases." },
    { key: "INITIATE_CHECKOUT", label: "Initiate Checkout", tooltip: "Mid-funnel signal. Finds people close to buying." },
  ],
  OUTCOME_LEADS: [
    { key: "LEAD", label: "Lead", tooltip: "Optimizes for form submissions and sign-ups." },
    { key: "COMPLETE_REGISTRATION", label: "Complete Registration", tooltip: "Optimizes for completed registrations." },
  ],
  OUTCOME_TRAFFIC: [
    { key: "LANDING_PAGE_VIEW", label: "Landing Page View", tooltip: "Finds people who actually load the page, not just click." },
    { key: "LINK_CLICK", label: "Link Click", tooltip: "Optimizes for clicks to your site." },
  ],
  OUTCOME_AWARENESS: [],
};

/** Default event for each objective. */
export function getDefaultEvent(objectiveKey) {
  const events = OPTIMIZATION_EVENTS[objectiveKey];
  return events?.[0]?.key || "PURCHASE";
}

export default function OptimizationEventSelector({ value, recommended, onChange, objectiveKey, availablePixelEvents }) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const events = OPTIMIZATION_EVENTS[objectiveKey] || OPTIMIZATION_EVENTS.OUTCOME_SALES;

  return (
    <div className="flex flex-col gap-1 px-3 pb-2">
      {events.map((evt) => {
        const isSelected = value === evt.key;
        const isRec = evt.key === recommended;
        const hasPixelData = !availablePixelEvents || availablePixelEvents.some(e => e.eventType === evt.key);

        return (
          <div key={evt.key}>
            <button
              type="button"
              onClick={() => onChange(evt.key)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-left text-[13px] transition-colors w-full
                ${isSelected ? "bg-ink text-paper" : "hover:bg-slate/5 text-ink"}
                ${!hasPixelData ? "opacity-50" : ""}`}
            >
              <span className="font-medium">{evt.label}</span>
              {isRec && (
                <span className={`text-[10px] ${isSelected ? "text-paper/60" : "text-plum"}`}>
                  recommended
                </span>
              )}
              <div
                className="ml-auto relative"
                onMouseEnter={() => setHoveredKey(evt.key)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                <InformationCircleIcon
                  className={`w-4 h-4 ${isSelected ? "text-paper/40" : "text-slate/30 hover:text-slate/50"}`}
                />
                {hoveredKey === evt.key && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 px-3 py-2 rounded-lg bg-ink text-paper text-[11px] leading-snug shadow-lg z-50 pointer-events-none">
                    {evt.tooltip}
                  </div>
                )}
              </div>
            </button>
            {!hasPixelData && (
              <p className="text-[10px] text-slate/40 px-3 -mt-0.5">Your pixel hasn't recorded this event yet</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
