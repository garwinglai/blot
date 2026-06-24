"use client";

import { ArrowRightIcon, LinkIcon } from "@heroicons/react/24/outline";

/**
 * A platform move — something the owner fixes on Blot (e.g. link a product), not on Meta.
 * Lives in the moves sidebar as a compact action card: the title + an in-app CTA button.
 */
export default function ReportPlatformItem({ finding, onAction }) {
  const cta = finding.signal_data?.platform_cta || {};
  return (
    <div className="flex gap-2.5">
      <LinkIcon className="w-4 h-4 shrink-0 mt-px text-slate/70" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-[12px] font-semibold text-ink leading-snug">{finding.title}</p>
        {finding.description && <p className="mt-1 text-[11px] text-ink/55 leading-relaxed">{finding.description}</p>}
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => onAction?.(cta)}
            className="inline-flex items-center gap-1.5 rounded-md border border-plum/30 bg-plum/[0.06] px-2.5 py-1 text-[12px] font-medium text-plum transition-colors hover:bg-plum/12"
          >
            {cta.label || "Open"}
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
