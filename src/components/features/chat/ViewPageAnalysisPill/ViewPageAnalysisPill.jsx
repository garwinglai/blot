"use client";

import { MagnifyingGlassCircleIcon } from "@heroicons/react/24/outline";
import ComposerPill from "@/components/features/chat/ComposerPill";
import { ageShort, ageInWords } from "@/lib/utils/ageInWords";

/**
 * "View Page Analysis" — opens the landing-page read Blot did while building the campaign.
 *
 * ⚠️ THIS IS THE SURFACE THAT MADE A FULL READ WORTH PAYING FOR AT BUILD TIME. The pre-launch
 * check used to be deliberately shallow, because the only place its findings could land was the
 * chat reply at the exact moment the owner is least able to act on them — thumb over Launch, told
 * in the same breath that none of it blocks the launch. With somewhere to put the rest, the reply
 * keeps the fatal findings and everything else waits here, where the owner comes to look.
 *
 * ⚠️ IT SAYS PAGE, NOT LANDING PAGE, AND NOT AUDIT. "Landing page analysis" does not fit the row
 * beside "View Draft" at any width worth having, and "audit" is a word that sounds like a
 * penalty — this is Blot's read of a page they own.
 */
export default function ViewPageAnalysisPill({ onClick, viewed = false, analyzedAt = null }) {
  /**
   * ⚠️ THE AGE RIDES ON THE PILL BECAUSE THE REPLY CANNOT BE TRUSTED TO CARRY IT. A campaign build
   * reuses a page read for up to a week, and Blot is told to say so — it dropped that sentence on
   * every one of three live builds, presenting a two-hour-old read as something it had just done.
   * Nothing here depends on a model remembering.
   *
   * Absent on a read from this turn, which needs no qualifier: a bare pill means "just now".
   */
  const age = ageShort(analyzedAt);
  return (
    <ComposerPill
      icon={MagnifyingGlassCircleIcon}
      label="View Page Analysis"
      badge={age}
      ariaLabel={age ? `View the landing page analysis, read ${ageInWords(analyzedAt)}` : "View the landing page analysis"}
      onClick={onClick}
      viewed={viewed}
    />
  );
}
