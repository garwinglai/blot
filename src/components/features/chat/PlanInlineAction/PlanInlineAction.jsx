"use client";

import { DocumentTextIcon } from "@heroicons/react/24/outline";

export default function PlanInlineAction({ onViewPlan, viewed }) {
  if (viewed) {
    return (
      <div className="mt-3 space-y-1">
        <p className="text-sm text-slate/60 italic">reviewing plan</p>
        <p className="text-sm text-slate/70">
          Once approved, we'll move onto creatives and hooks.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm text-slate/70">
        Once approved, we'll move onto creatives and hooks.
      </p>
      <button
        type="button"
        onClick={onViewPlan}
        className="flex items-center gap-2 px-3.5 py-1.5 text-[13px] font-medium rounded-md bg-coal text-white hover:bg-coal/90 transition-colors"
      >
        <DocumentTextIcon className="w-4 h-4" />
        View Plan
      </button>
    </div>
  );
}
