"use client";

import { ChevronRightIcon } from "@heroicons/react/24/outline";
import DraftApprovalActionButtons from "./DraftApprovalActionButtons";

export default function CollapsedDraftHeader({ title, onExpand, ...actionProps }) {
  return (
    <div className="px-5 py-3 flex items-center justify-between gap-4 border-b border-slate/10">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <h3 className="text-base font-semibold text-ink truncate flex-1 min-w-0">{title}</h3>
        <button
          type="button"
          onClick={onExpand}
          className="p-1 rounded hover:bg-slate/10 text-slate/70 hover:text-ink shrink-0"
          aria-label="Expand draft details"
        >
          <ChevronRightIcon className="w-4 h-4" />
        </button>
      </div>
      <DraftApprovalActionButtons {...actionProps} />
    </div>
  );
}
