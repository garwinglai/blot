"use client";

/**
 * The shape of the review cards, while we find out whether there are any.
 *
 * ⚠️ IT EXISTS TO STOP A WRONG SCREEN, NOT TO FILL A GAP. WelcomeOverlay picks
 * between the four-step tour and the review cards from two SWR reads, and before
 * this it made that choice while both were still empty — so every claimed
 * account was shown the tour first and watched it swap. Holding the choice
 * needs somewhere to hold it, and this is that place.
 *
 * ⚠️ IT MATCHES THE REVIEW CARDS, NOT THE TOUR, EVEN THOUGH EITHER COULD FOLLOW.
 * Almost every account reaching this screen came through /start and has a read
 * waiting, so guessing the common case keeps the layout still for nearly
 * everyone. The rare tour still swaps in, which is no worse than what it does
 * today.
 */
export default function WelcomeReviewSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-4 h-[15px] w-32 rounded bg-slate/15" />
      <div className="flex flex-col gap-3">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-lg border border-slate/20 bg-raised p-4"
          >
            <div className="h-[14px] w-2/5 rounded bg-slate/15" />
            <div className="mt-2.5 h-[13px] w-full rounded bg-slate/10" />
            <div className="mt-1.5 h-[13px] w-3/4 rounded bg-slate/10" />
          </div>
        ))}
      </div>
    </div>
  );
}
