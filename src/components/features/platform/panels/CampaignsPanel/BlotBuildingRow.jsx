"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The gap between "Blot builds it" and a draft existing.
 *
 * Blot writes nothing until it has a plan worth saving, which is right — but it
 * means the Drafts tab has nothing to show for a conversation that may run
 * several minutes. Without this the owner picks a product, watches the panel not
 * change, and reasonably concludes the button did nothing.
 *
 * It is a placeholder, not a progress bar: it claims no percentage and no
 * estimate, because nothing here knows either. It says where the work is
 * happening and what will appear when it is done.
 */
export default function BlotBuildingRow({ productName, onDismiss }) {
  return (
    <div className="mb-3 flex items-start gap-3 rounded-xl border border-plum/25 bg-plum/5 px-4 py-3">
      <span
        className="mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 border-plum/30 border-t-plum animate-spin"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">
          {productName ? `Planning a campaign for ${productName}` : "Planning your campaign"}
        </p>
        <p className="text-[12px] text-slate leading-relaxed mt-0.5">
          Finish it in the chat — Blot has a few questions. The draft appears here as soon as
          it has one.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 p-1 -mr-1 -mt-1 rounded-md text-slate/60 hover:text-ink hover:bg-slate/10 transition-colors"
        aria-label="Dismiss"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
