"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The gap between "Have Blot generate" and a draft existing.
 *
 * Blot writes nothing until it has a plan worth saving, which is right — but it
 * means the Drafts tab has nothing to show for a conversation that may run
 * several minutes. Without this the owner picks a product, watches the panel not
 * change, and reasonably concludes the button did nothing.
 *
 * It is a placeholder, not a progress bar: it claims no percentage and no
 * estimate, because nothing here knows either. It says where the work is
 * happening and what will appear when it is done.
 *
 * ⚠️ AND IT IS NOT A DEAD END. Whoever asked Blot to build it can change their
 * mind halfway through, so both ways out sit on the row rather than being
 * something to discover. Both stop the turn Blot is in the middle of: the button
 * then opens the same builder the "+ Campaign" manual path opens, and the ✕ just
 * stops. ⚠️ THE ✕ IS NOT A "HIDE THIS". Leaving Blot planning a campaign in the
 * background after the owner has closed the only thing telling them it is
 * happening is how credits get spent on a campaign nobody is waiting for.
 */
export default function BlotBuildingRow({ productName, onStop, onBuildMyself, busy = false, error = null }) {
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
          Finish it in the chat. Blot has a few questions, and the draft appears here as soon
          as it has one.
        </p>
        {onBuildMyself && (
          <button
            type="button"
            onClick={onBuildMyself}
            disabled={busy}
            className="mt-2 px-2.5 py-1 text-[12px] font-medium text-plum border border-plum/30 bg-plum/10 rounded-md hover:bg-plum/20 transition-colors disabled:opacity-50"
          >
            {busy ? "Opening the builder..." : "Stop Blot and build myself"}
          </button>
        )}
        {error && <p className="mt-1.5 text-[12px] text-apricot-deep">{error}</p>}
      </div>
      <button
        type="button"
        onClick={onStop}
        className="shrink-0 p-1 -mr-1 -mt-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
        aria-label="Stop Blot building this campaign"
        title="Stop building"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
