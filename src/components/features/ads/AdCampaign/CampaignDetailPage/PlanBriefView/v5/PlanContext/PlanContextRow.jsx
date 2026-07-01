"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";

// Definition-list-style row used by the Summary context block. Left column
// holds the label, right column holds the value. When `onEdit` is provided
// (and the plan is in an editable state), an Edit button on the right
// opens that field's modal. `aside` renders below the value as a quieter
// sub-line (computed derivatives like profit-per-sale).
//
// `complete` (optional) shows a completion marker to the LEFT of the label: a
// filled plum check when the field has a value, a hollow ring when it still
// needs input. Omit the prop to render no marker. These reflect what's filled
// in the plan — they never block the plan, only signal what's left to edit.
export default function PlanContextRow({ label, children, aside, onEdit, action, complete }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-slate/10 last:border-b-0">
      {complete !== undefined && (
        <span className="shrink-0 mt-0.5" aria-hidden="true">
          {complete ? (
            <CheckCircleIcon className="w-4 h-4 text-plum" />
          ) : (
            <span className="block w-4 h-4 rounded-full border-2 border-slate/35" />
          )}
        </span>
      )}
      {/* Label stacks above the value on a narrow panel and sits in a fixed
          128px column beside it once the container is wide enough. */}
      <div className="min-w-0 flex-1 flex flex-col gap-0.5 @min-[440px]:flex-row @min-[440px]:items-baseline @min-[440px]:gap-3">
        <div className="@min-[440px]:w-32 shrink-0 text-[12px] text-slate uppercase tracking-wide">{label}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-ink leading-relaxed flex items-center flex-wrap gap-x-2 gap-y-1">
            {children}
          </div>
          {aside && <div className="mt-0.5 text-[12px] text-slate leading-relaxed">{aside}</div>}
        </div>
      </div>
      {(onEdit || action) && (
        <div className="shrink-0 mt-0.5">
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
