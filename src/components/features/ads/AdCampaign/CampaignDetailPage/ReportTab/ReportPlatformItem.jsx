"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * A platform move — something the owner fixes on Blot (e.g. link a product), not
 * on Meta. Same shape as a Meta move, but its button navigates in-app instead of
 * approving a change. Title, reason, and CTA label come from the finding.
 */
export default function ReportPlatformItem({ index, finding, onAction }) {
  const cta = finding.signal_data?.platform_cta || {};
  return (
    <div className="flex gap-3.5">
      <span className="text-[13px] text-slate tabular-nums mt-px">{index}</span>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-semibold text-ink">{finding.title}</p>
        {finding.description && (
          <p className="text-[13px] text-ink/80 leading-relaxed mt-1.5">{finding.description}</p>
        )}
        <button
          type="button"
          onClick={() => onAction?.(cta)}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-paper bg-plum hover:bg-plum/90 transition-colors px-3.5 py-1.5 rounded-md mt-3"
        >
          {cta.label || "Open"}
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
