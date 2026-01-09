"use client";

import { MAX_RESULTS_OPTIONS } from "@/data/leadEnrichments";

export function CountSelector({ maxResults, setMaxResults }) {
  return (
    <div>
      <h4 className="text-lg font-medium text-ink mb-1">Up to how many?</h4>
      <p className="text-sm text-slate mb-3">We filter for quality, so fewer high-relevance leads may return</p>
      <div className="flex items-center gap-2 text-sm">
        {MAX_RESULTS_OPTIONS.map((count) => {
          const isDisabled = count > 25;
          const isSelected = maxResults === count;
          return (
            <button
              key={count}
              onClick={() => !isDisabled && setMaxResults(count)}
              disabled={isDisabled}
              className={`px-2 py-1 transition-colors ${
                isDisabled
                  ? "text-slate/30 cursor-not-allowed"
                  : isSelected
                    ? "bg-ink text-paper cursor-pointer"
                    : "text-slate hover:text-ink cursor-pointer"
              }`}
            >
              [{count}]
            </button>
          );
        })}
      </div>
    </div>
  );
}
