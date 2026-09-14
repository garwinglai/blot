"use client";

import { LoadingSpinner } from "@/components/ui";

/**
 * What a tutorial card collapses to once it has been answered.
 *
 * Answered cards collapse, they do not disappear: a full card left at full
 * height fills the transcript with history, but removing one outright would
 * leave the step above it still asking for something already done, with no
 * sign it counted. One line with a tick answers both.
 *
 * No icon means work still in flight, so it spins.
 */
export default function TutorialDoneRow({ icon: Icon, tone, children }) {
  return (
    <div className={`mt-2 flex items-center gap-2 text-[13px] ${tone}`}>
      {Icon ? <Icon className="h-4 w-4 shrink-0" /> : <LoadingSpinner size="xs" className="shrink-0" />}
      <span>{children}</span>
    </div>
  );
}
