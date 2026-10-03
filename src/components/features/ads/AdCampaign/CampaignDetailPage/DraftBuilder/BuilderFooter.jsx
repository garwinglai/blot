"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * One button, and an honest reason when it is off.
 *
 * Off the Review node it reads "Next: Review" and unlocks when the tree has no
 * warnings left. It is the only way to Review: the tree has no row for it. On
 * Review it becomes "Launch as Drafts in Meta" — the
 * label says drafts because that is what the push actually creates: campaign,
 * ad sets, and ads, all paused, waiting for the owner to turn them on.
 *
 * ⚠️ A DISABLED BUTTON WITH NO REASON IS THE WORST STATE A FORM CAN BE IN. The
 * hint beside it names the count of what is left, and the tree names each one,
 * so nobody has to hunt for the blank that is holding them up.
 *
 * While Blot is still generating the ads, that progress is a column beside the
 * pane (GeneratingStatus, docked by DraftBuilder), not part of this bar.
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
  // The campaign's monitoring agent, rendered at the far left of this bar. A node, not a set of
  // ids, because this bar knows about buttons and nothing about schedules.
  autoAgent = null,
}) {
  // Launched: the draft stays as a record, and the action goes to the live
  // campaign — a different screen, not a dead grey "Launched".
  if (isLaunched) {
    return (
      <Bar autoAgent={autoAgent}>
        <button
          type="button"
          onClick={onViewCampaign}
          disabled={!onViewCampaign}
          className="self-stretch px-4 py-2 rounded-lg bg-sage text-cream text-[13px] font-medium hover:bg-sage/90 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 disabled:bg-slate/30 disabled:cursor-not-allowed"
        >
          <CheckIcon className="w-3.5 h-3.5" strokeWidth={3} />
          View campaign
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
      </Bar>
    );
  }

  const label = onReviewNode ? "Launch as Drafts in Meta" : "Next: Review";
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
    <Bar autoAgent={autoAgent}>
      {hint && <span className="text-[12px] text-slate whitespace-nowrap">{hint}</span>}
      <button
        type="button"
        onClick={() => handler?.()}
        disabled={disabled || busy || !handler}
        className="self-stretch inline-flex items-center px-4 py-2 rounded-lg bg-apricot text-ink text-[13px] font-medium hover:bg-apricot/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
      >
        {busy ? "Working…" : label}
      </button>
    </Bar>
  );
}

function Bar({ autoAgent, children }) {
  return (
    <div className="relative bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      {/* ⚠️ THE AGENT SITS BESIDE THE ACTION, NOT ACROSS THE BAR FROM IT (owner call 2026-09-22).
          Pinned to the far left it read as a separate feature with a lake of empty bar between
          it and the thing it describes. It is the flexible half of this group, so `min-w-0` here
          and `shrink-0` on the action is what truncates its sentence rather than pushing Launch
          off a narrow panel. The row stretches so the action matches the agent's two-line
          height instead of floating short beside it. */}
      <div className="px-6 py-3 flex items-stretch justify-end gap-3">
        {autoAgent && <div className="flex min-w-0 items-center">{autoAgent}</div>}
        <div className="flex shrink-0 items-center gap-3">{children}</div>
      </div>
    </div>
  );
}
