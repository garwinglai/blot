"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";

// Definition-list-style row used by the Summary context block. Left column
// holds the label, right column holds the value. When `onEdit` is provided
// (and the plan is in an editable state), an Edit button on the right
// opens that field's modal. `aside` renders below the value as a quieter
// sub-line (computed derivatives like profit-per-sale).
export default function PlanContextRow({ label, children, aside, onEdit, action }) {
  return (
    <div className="flex items-baseline gap-4 py-3 border-b border-slate/10 last:border-b-0">
      <div className="w-32 shrink-0 text-[12px] text-slate uppercase tracking-wide">{label}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-ink leading-relaxed flex items-center flex-wrap gap-x-2 gap-y-1">
          {children}
        </div>
        {aside && <div className="mt-0.5 text-[12px] text-slate leading-relaxed">{aside}</div>}
      </div>
      {(onEdit || action) && (
        <div className="shrink-0 self-center">
          {action || (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1 text-[12px] text-slate hover:text-plum px-2 py-1 rounded-md hover:bg-plum/5 transition-colors"
            >
              <PencilSquareIcon className="w-3.5 h-3.5" />
              Edit
            </button>
          )}
        </div>
      )}
    </div>
  );
}
