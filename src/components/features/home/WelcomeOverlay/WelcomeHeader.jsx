"use client";

import BlobbyHeader from "@/components/ui/BlobbyHeader";

/**
 * Blottie centered over the title. One blob rather than the full five: the
 * trail reserves layout height above her, and every pixel it takes is a pixel
 * step 4 loses off the bottom of a 900px-tall laptop screen.
 */
/**
 * ⚠️ THE SUBTITLE IS A PROP BECAUSE THERE ARE TWO WELCOME SCREENS NOW. "All you
 * need to know in 4 steps" is the four-step tour's line, and it was still being
 * printed over the review screen, which has two cards and no steps at all — so
 * the first thing a new account read was a count of a thing that was not on the
 * page. See WelcomeOverlay for which branch renders when.
 */
export default function WelcomeHeader({ completedCount, total, subtitle }) {
  return (
    <div className="flex flex-col items-center text-center">
      <BlobbyHeader reserveTrailSpace trailSteps={1} className="mb-2" />
      {/* Size carries this, not weight. It is the largest thing on the page by
          a wide margin, so it can stay light and still read first. */}
      <h1 className="text-[30px] leading-tight font-light text-ink">Welcome to Blot</h1>
      {/* Progress rides the subtitle rather than taking a line of its own —
          a third centered line costs 22px the steps below need. */}
      <p className="mt-2 text-sm text-slate">
        {subtitle || (
          <>
            All you need to know in 4 steps
            <span className="text-slate"> · {completedCount} of {total} done</span>
          </>
        )}
      </p>
    </div>
  );
}
