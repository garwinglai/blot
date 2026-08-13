"use client";

import BlobbyHeader from "@/components/ui/BlobbyHeader";

/**
 * Blottie centered over the title. One blob rather than the full five: the
 * trail reserves layout height above her, and every pixel it takes is a pixel
 * step 4 loses off the bottom of a 900px-tall laptop screen.
 */
export default function WelcomeHeader({ completedCount, total }) {
  return (
    <div className="flex flex-col items-center text-center">
      <BlobbyHeader reserveTrailSpace trailSteps={1} className="mb-2" />
      {/* Size carries this, not weight. It is the largest thing on the page by
          a wide margin, so it can stay light and still read first. */}
      <h1 className="text-[30px] leading-tight font-light text-ink">Welcome to Blot</h1>
      {/* Progress rides the subtitle rather than taking a line of its own —
          a third centered line costs 22px the steps below need. */}
      <p className="mt-2 text-sm text-slate">
        All you need to know in 4 steps
        <span className="text-slate/50"> · {completedCount} of {total} done</span>
      </p>
    </div>
  );
}
