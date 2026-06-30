"use client";

import { CheckCircleIcon, ChatBubbleLeftIcon } from "@heroicons/react/24/outline";

/**
 * A non-executable recommendation — a check the owner should run that isn't a Meta action
 * (e.g. "confirm lead quality"). Just the check + Ask Blot; the reasoning rides into chat.
 */
export default function ReportAdvisoryItem({ advisory, campaignId }) {
  function handleChat() {
    if (typeof window === "undefined") return;
    const text = `Tell me about this check: ${advisory.title}.${advisory.why ? ` ${advisory.why}` : ""}`;
    window.dispatchEvent(new CustomEvent("blot:auto-send", { detail: { text, campaignId } }));
  }

  return (
    <div className="flex gap-2.5">
      <CheckCircleIcon className="w-4 h-4 shrink-0 mt-px text-slate/35" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-ink leading-snug">{advisory.title}</p>
        {advisory.why && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{advisory.why}</p>}
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={handleChat}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate transition-colors hover:text-ink"
          >
            <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
            Ask Blot
          </button>
        </div>
      </div>
    </div>
  );
}
