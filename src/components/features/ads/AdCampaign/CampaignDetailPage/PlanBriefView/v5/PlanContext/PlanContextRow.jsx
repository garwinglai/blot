"use client";

import { useState } from "react";
import { PencilSquareIcon, InformationCircleIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import Tooltip from "@/components/ui/Tooltip";

// Definition-list-style row used by the Summary context block. Left column
// holds the label, right column holds the value.
//
// `info` (static help): renders a ⓘ beside the label. The icon flows inline
// right after the last word, so it sits equally close whether the label is one
// line or two. Its text shows on hover/focus. Use for "what is this" help.
//
// `aside` (contextual detail): a per-plan note (a rationale, a computed
// figure). It's collapsed by default behind a chevron next to the value and
// expands on click — keeping the row scannable while the detail stays one tap
// away. Reserve it for text specific to THIS plan, not generic help.
//
// `onEdit` renders an icon-only pencil with an "Edit" tooltip on hover.
//
// `complete` (optional) shows a completion marker to the LEFT of the label: a
// filled plum check when the field has a value, a hollow ring when it still
// needs input. Omit the prop to render no marker. These reflect what's filled
// in the plan — they never block the plan, only signal what's left to edit.
export default function PlanContextRow({ label, children, aside, info, onEdit, action, complete }) {
  const [showAside, setShowAside] = useState(false);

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
        <div className="@min-[440px]:w-44 shrink-0 whitespace-nowrap text-[12px] text-slate uppercase tracking-wide leading-tight">
          {label}
          {info && (
            <Tooltip label={info} className="align-middle ml-1">
              <InformationCircleIcon
                className="w-3.5 h-3.5 text-slate/45 hover:text-slate transition-colors cursor-help"
                tabIndex={0}
                role="img"
                aria-label={`About ${label}`}
              />
            </Tooltip>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-ink leading-relaxed flex items-center flex-wrap gap-x-2 gap-y-1">
            {children}
            {aside && (
              <button
                type="button"
                onClick={() => setShowAside((v) => !v)}
                aria-expanded={showAside}
                aria-label={showAside ? "Hide details" : "Show details"}
                className="inline-flex items-center justify-center w-4 h-4 rounded text-slate/45 hover:text-plum hover:bg-plum/5 transition-colors"
              >
                <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${showAside ? "rotate-180" : ""}`} />
              </button>
            )}
          </div>
          {aside && showAside && <div className="mt-1 text-[12px] text-slate leading-relaxed">{aside}</div>}
        </div>
      </div>
      {(onEdit || action) && (
        <div className="shrink-0 mt-0.5">
          {action || (
            <Tooltip label="Edit">
              <button
                type="button"
                onClick={onEdit}
                aria-label="Edit"
                className="inline-flex items-center justify-center p-1.5 rounded-md text-slate hover:text-plum hover:bg-plum/5 transition-colors"
              >
                <PencilSquareIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}
