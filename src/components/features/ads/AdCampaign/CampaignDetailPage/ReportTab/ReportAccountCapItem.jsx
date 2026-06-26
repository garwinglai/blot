"use client";

import { ArrowRightIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";

/**
 * Account spending-limit card — the account-wide cap that throttles EVERY campaign when hit,
 * not just this one. Alert-styled (apricot) so it draws the eye, but it's a clickable action,
 * not a static warning: tapping it opens chat seeded for the move, where Blot surfaces the blast
 * radius (which other campaigns resume) and raises/removes the cap on explicit consent. Same
 * blot:auto-send handoff as the action cards' "Next".
 */
export default function ReportAccountCapItem({ finding, campaignId }) {
  function handleSetUp() {
    if (typeof window === "undefined") return;
    const text = `Let's work on this: raise my ad account's spending limit. ${finding.description || "The account hit its spending limit, so Meta stopped delivery across every campaign."} Walk me through it and the impact on my other campaigns before changing anything.`;
    window.dispatchEvent(new CustomEvent("blot:auto-send", { detail: { text, campaignId } }));
  }

  return (
    <div className="flex gap-2.5 rounded-xl border border-apricot/40 bg-apricot/[0.07] px-3.5 py-3">
      <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-px text-apricot" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-ink leading-snug">{finding.title}</p>
        {finding.description && <p className="mt-1 text-[12px] text-ink/60 leading-relaxed">{finding.description}</p>}
        <div className="mt-2.5">
          <button
            type="button"
            onClick={handleSetUp}
            className="inline-flex items-center gap-1.5 rounded-md border border-apricot/40 bg-apricot/12 px-2.5 py-1 text-[12px] font-medium text-apricot transition-colors hover:bg-apricot/20"
          >
            Raise the limit
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
