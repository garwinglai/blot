"use client";

import { ThinkingIndicator } from "@/components/features/chat";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * "Blot is about to say something", under the last message.
 *
 * ⚠️ THE PRESS USED TO LAND IN SILENCE. Picking a suggestion or pressing Complete
 * writes a real message row, and between the click and that row arriving there is
 * a round trip plus the dock's own flight up to the composer. For that second the
 * chat showed nothing at all, the dock row ticked, and the press read as having
 * missed — which is exactly the moment somebody presses it again. Owner's call
 * 2026-09-10.
 *
 * ⚠️ THE SAME ROW EVERY REAL TURN USES, NOT A SPINNER OF ITS OWN. What is coming
 * IS Blot speaking in the chat, so it should announce itself the way Blot
 * speaking always does. A second kind of loading state here would teach the owner
 * that these two things are different, and they are not.
 *
 * ⚠️ IT SITS BELOW THE MESSAGES, NEVER IN THE TRANSCRIPT. The transcript draws
 * above every message, which is the whole bug the walkthrough's answers were
 * moved out of it to fix — an indicator up there would be pointing at the top of
 * the thread for a row landing at the bottom. See ActiveView's `coda`.
 */
export default function TutorialSayingRow() {
  const { saying } = useTutorial();
  if (!saying) return null;
  return (
    <div className="py-3">
      {/* No `cycling`: this is a second or two, and a phrase that changes once
          mid-wait reads as a glitch rather than as progress. */}
      <ThinkingIndicator step="Writing" />
    </div>
  );
}
