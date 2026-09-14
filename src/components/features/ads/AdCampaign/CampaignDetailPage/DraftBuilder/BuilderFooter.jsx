"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * One button, and an honest reason when it is off.
 *
 * Off the Review node it reads "Review" and unlocks when the tree has no
 * warnings left. It is the only way to Review: the tree has no row for it. On
 * Review it becomes "Launch as Drafts in Meta" — the
 * label says drafts because that is what the push actually creates: campaign,
 * ad sets, and ads, all paused, waiting for the owner to turn them on.
 *
 * ⚠️ A DISABLED BUTTON WITH NO REASON IS THE WORST STATE A FORM CAN BE IN. The
 * hint beside it names the count of what is left, and the tree names each one,
 * so nobody has to hunt for the blank that is holding them up.
 */
export default function BuilderFooter({
  onReview,
  onLaunch,
  onViewCampaign,
  isLaunched = false,
  onReviewNode = false,
  ready = false,
  launchBlocked = false,
  missingCount = 0,
  busy = false,
  loading = false,
}) {
  // Launched: the draft stays as a record, and the action goes to the live
  // campaign — a different screen, not a dead grey "Launched".
  if (isLaunched) {
    return (
      <Bar>
        <button
          type="button"
          onClick={onViewCampaign}
          disabled={!onViewCampaign}
          className="px-4 py-2 rounded-lg bg-sage text-cream text-[13px] font-medium hover:bg-sage/90 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 disabled:bg-slate/30 disabled:cursor-not-allowed"
        >
          <CheckIcon className="w-3.5 h-3.5" strokeWidth={3} />
          View campaign
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
      </Bar>
    );
  }

  const label = onReviewNode ? "Launch as Drafts in Meta" : "Review";
  const disabled = onReviewNode ? launchBlocked || !ready : !ready;
  const handler = onReviewNode ? onLaunch : onReview;

  // Only speak while we actually know. Every level answers from a different
  // source and they settle at different times; a count rendered mid-load claims
  // work is left that may already be done.
  const hint = loading
    ? null
    : missingCount > 0
      ? `${missingCount} thing${missingCount === 1 ? "" : "s"} left`
      : onReviewNode && launchBlocked
        ? "check the gates above"
        : null;

  return (
    <Bar>
      {hint && <span className="text-[12px] text-slate whitespace-nowrap">{hint}</span>}
      <button
        type="button"
        onClick={() => handler?.()}
        disabled={disabled || busy || !handler}
        className="px-4 py-2 rounded-lg bg-apricot text-ink text-[13px] font-medium hover:bg-apricot/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
      >
        {busy ? "Working…" : label}
      </button>
    </Bar>
  );
}

function Bar({ children }) {
  return (
    <div className="bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      <div className="px-6 py-3 flex items-center justify-end gap-3">{children}</div>
    </div>
  );
}
