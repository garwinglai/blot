"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { LEAD_QUERY_EXAMPLES } from "@/data/leadExamples";

export function QueryExamples({ onSelect }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
      >
        See examples
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="flex flex-col gap-1">
          {LEAD_QUERY_EXAMPLES.map((example, i) => (
            <button
              key={i}
              onClick={() => { onSelect(example); setIsOpen(false); }}
              className="text-xs text-slate/80 hover:text-ink text-left transition-colors py-0.5"
            >
              {example}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
