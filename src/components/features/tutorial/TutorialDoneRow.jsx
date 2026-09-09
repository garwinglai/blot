"use client";

import { LoadingSpinner } from "@/components/ui";

/**
 * What a tutorial card collapses to once it has been answered.
 *
 * ⚠️ ANSWERED CARDS COLLAPSE, THEY DO NOT DISAPPEAR. Both rules matter and they
 * pull in opposite directions. A full card is a question — logo, domain, title,
 * explanation, button — and by the end of the walkthrough there are eight of
 * them, so at full height the transcript is mostly history sitting between the
 * owner and the step they are on. But removing one outright is worse: the step
 * above it still reads "Connect Meta", and a walkthrough that deletes the thing
 * it just asked for leaves the owner unsure whether it counted. One line with a
 * tick answers both.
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
