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
 *
 * `status` is the other half of that answer: while Blot is still generating the
 * ads, the thing holding Review up is not a blank the owner can fill — it is
 * work in progress. It FLOATS above this bar rather than sitting in it, so the
 * bar itself stays the campaign's controls and nothing competes for that row.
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
  status = null,
  // The campaign's monitoring agent, rendered at the far left of this bar. A node, not a set of
  // ids, because this bar knows about buttons and nothing about schedules.
  autoAgent = null,
}) {
  // Launched: the draft stays as a record, and the action goes to the live
  // campaign — a different screen, not a dead grey "Launched".
  if (isLaunched) {
    return (
      <Bar status={status} autoAgent={autoAgent}>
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
    <Bar status={status} autoAgent={autoAgent}>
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

// ⚠️ `status` sits inside the bar's own padding, not over it. A floating card
// anchored above this bar was clipped at its corners by the panel edge and
// covered the field underneath it.
function Bar({ status, autoAgent, children }) {
  return (
    <div className="relative bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      {/**
        * ⚠️ THE BUILD STATUS FLOATS, CENTRED, ABOVE THE BAR (owner call 2026-09-22). It used to
        * sit INSIDE the bar beside Review, and once the campaign's Auto-agent arrived on the
        * same row the two fought for a strip that is only ever one line tall. Out of the row,
        * the bar holds only controls and the status stops shortening the agent's sentence.
        *
        * ⚠️ CENTRED IS WHAT MAKES FLOATING SAFE HERE, AND IT IS WHY THE EARLIER ATTEMPT FAILED.
        * Floating it bottom-RIGHT put it flush against the panel edge, which clipped its rounded
        * corners and its glow ring, because the builder sits inside a DrawerBoundary that is
        * `overflow-hidden`. Centred, with a width cap that keeps it clear of both edges and a
        * margin above the bar, nothing crops it and it covers no field it is reporting on.
        */}
      {status && (
        <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 flex w-max max-w-[calc(100%-3rem)] -translate-x-1/2 justify-center">
          {/* The card inside is interactive (View ads, Stop), so the clicks come back on. */}
          <div className="pointer-events-auto min-w-0">{status}</div>
        </div>
      )}
      {/* ⚠️ THE AGENT SITS BESIDE THE ACTION, NOT ACROSS THE BAR FROM IT (owner call 2026-09-22).
          Pinned to the far left it read as a separate feature with a lake of empty bar between
          it and the thing it describes. It is the flexible half of this group, so `min-w-0` here
          and `shrink-0` on the action is what truncates its sentence rather than pushing Launch
          off a narrow panel. */}
      <div className="px-6 py-3 flex items-center justify-end gap-3">
        {autoAgent && <div className="flex min-w-0 items-center">{autoAgent}</div>}
        <div className="flex shrink-0 items-center gap-3">{children}</div>
      </div>
    </div>
  );
}
