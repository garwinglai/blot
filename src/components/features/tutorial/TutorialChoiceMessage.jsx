"use client";

import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { taskForChoiceId } from "@/lib/tutorial/choiceMessage";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialTasks } from "./useTutorialTasks";
import TutorialChoiceSection from "./TutorialChoiceSection";
import TutorialOutro from "./TutorialOutro";

/**
 * One of Blot's walkthrough answers, rendered from its row in the thread.
 *
 * ⚠️ THE ROW HOLDS A MARKER AND THE SCRIPT HOLDS THE WORDS. Only which choice was
 * picked is stored, so a copy edit still reaches every account mid-walkthrough —
 * the property the derived transcript was built for — while the row itself is
 * what pins the answer to its place in the conversation. See choiceMessage.js.
 *
 * ⚠️ ANALYSE HAS THREE ANSWERS AND ONLY ONE IS THE FEATURE. No Meta means there
 * is nothing to read; Meta with no campaigns means the same thing for a different
 * reason. It is resolved HERE, at display time, off the live signals rather than
 * frozen into the row — an owner who connects Meta an hour later should not still
 * be reading "you skipped Meta".
 */
function guidanceFor(task, { metaConnected, hasCampaigns }) {
  const g = task.guidance || {};
  if (task.id !== "analyze_campaign") return g;
  if (!metaConnected) return { opening: g.noMeta, tryThis: g.tryThis };
  if (!hasCampaigns) return { opening: g.noCampaigns, tryThis: g.tryThis };
  return g;
}

export default function TutorialChoiceMessage({ choiceId, messageId }) {
  const { signals, tasks: picked, freshChoiceIds } = useTutorial();
  const visible = useTutorialTasks();

  /**
   * ⚠️ THE HOLD MOVED TO THE WRITE PATH AND MUST NOT COME BACK HERE. This used to
   * mount and then render nothing for half a second to let the dock finish flying
   * — which is a gap with a thinking row above it and a blank below it. The wait
   * now happens BEFORE the row is fetched at all (see sayInThread), so by the time
   * this mounts the flight is over and it can speak immediately.
   */
  const fresh = Boolean(messageId && freshChoiceIds?.has(messageId));

  const task = taskForChoiceId(choiceId);
  // A marker for a choice we no longer ship. The row's own text still renders as
  // an ordinary message, which is why this returns nothing rather than a gap.
  if (!task) return null;
  /**
   * ⚠️ THE ENDING IS A ROW TOO, AND IT TAKES NO HOLD AND NO GUIDANCE. It is the
   * last thing Blot says rather than an answer to a choice, so it goes straight
   * to TutorialOutro — which runs its own typewriter. See FINALE_CHOICE_ID.
   */
  if (task.isFinale) return <TutorialOutro />;

  /**
   * ⚠️ THE LIVE META COUNT, THROUGH THE SAME HOOK THE DOCK USES. `hasCampaigns`
   * off /api/tutorial is true for a campaign_plans row too, so drafting a plan
   * would otherwise conjure "I detected a few campaigns" for somebody running
   * nothing. A task surviving its `requires` filter is the answer.
   */
  const canAnalyze = visible.some((t) => t.id === "analyze_campaign");

  return (
    <TutorialChoiceSection
      task={task}
      guidance={guidanceFor(task, {
        metaConnected: Boolean(signals?.metaConnected),
        hasCampaigns: canAnalyze,
      })}
      // Whatever they have not picked yet, by the name on its own button.
      left={TUTORIAL_TASKS.filter((t) => !picked?.[t.signal]).map((t) => t.choice.toLowerCase())}
      /**
       * ⚠️ IT TYPES ONLY IF THIS SESSION IS THE ONE THAT CREATED IT. The write
       * path records the new row's id, so the answer writes itself out under the
       * button that was just pressed — and reopening the thread next week pastes
       * it like any other message in the history rather than replaying it.
       */
      animate={fresh}
    />
  );
}
