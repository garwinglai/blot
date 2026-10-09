"use client";

import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { taskForChoiceId } from "@/lib/tutorial/choiceMessage";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialTasks } from "./useTutorialTasks";
import TutorialChoiceSection from "./TutorialChoiceSection";
import TutorialOutro from "./TutorialOutro";
import TutorialAdTask from "./TutorialAdTask";
import TutorialAnalysisTask from "./TutorialAnalysisTask";
import TutorialCampaignTask from "./TutorialCampaignTask";
import CampaignBeat from "./CampaignBeat";
import TutorialBeat from "./TutorialBeat";

/**
 * One of Blot's walkthrough answers, rendered from its row in the thread.
 *
 * The row holds a marker and the script holds the words: only which choice
 * was picked is stored, so a copy edit still reaches every account
 * mid-walkthrough. See choiceMessage.js.
 *
 * Analyse has three answers and only one is the feature: no Meta means
 * there is nothing to read, Meta with no campaigns means the same for a
 * different reason. Resolved here, at display time, off the live signals
 * rather than frozen into the row, so an owner who connects Meta an hour
 * later does not keep reading "you skipped Meta".
 */
function guidanceFor(task, { metaConnected, hasCampaigns }) {
  const g = task.guidance || {};
  if (task.id !== "analyze_campaign") return g;
  if (!metaConnected) return { opening: g.noMeta, tryThis: g.tryThis };
  if (!hasCampaigns) return { opening: g.noCampaigns, tryThis: g.tryThis };
  return g;
}

export default function TutorialChoiceMessage({ choiceId, messageId }) {
  const { signals, tasksDone, freshChoiceIds } = useTutorial();
  const visible = useTutorialTasks();

  /**
   * The hold lives on the write path (see sayInThread), not here: by the
   * time this mounts the dock's flight animation is over, so it can speak
   * immediately rather than rendering a gap.
   */
  const fresh = Boolean(messageId && freshChoiceIds?.has(messageId));

  const task = taskForChoiceId(choiceId);
  // A marker for a choice we no longer ship. The row's own text still renders as
  // an ordinary message, which is why this returns nothing rather than a gap.
  if (!task) return null;
  /**
   * The ending is a row too, and it takes no hold and no guidance: it is the
   * last thing Blot says rather than an answer to a choice, so it goes
   * straight to TutorialOutro. See FINALE_CHOICE_ID.
   */
  if (task.isFinale) return <TutorialOutro />;
  // Walked live from here on: the row only marks where the task began.
  if (task.isBeat && task.campaign) return <CampaignBeat animate={fresh} />;
  if (task.isBeat) return <TutorialBeat beat={task} animate={fresh} />;
  if (task.tutorialTask === "ad") return <TutorialAdTask animate={fresh} />;
  if (task.tutorialTask === "analysis") return <TutorialAnalysisTask animate={fresh} />;
  if (task.tutorialTask === "campaign") return <TutorialCampaignTask animate={fresh} />;

  /**
   * The live Meta count, through the same hook the dock uses: `hasCampaigns`
   * off /api/tutorial is true for a campaign_plans row too, which would
   * otherwise conjure "I detected a few campaigns" for somebody running
   * nothing.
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
      left={TUTORIAL_TASKS.filter((t) => t.id !== task.id && !tasksDone?.[t.tutorialTask]).map((t) => t.choice.toLowerCase())}
      /**
       * Types only if this session is the one that created it: the write
       * path records the new row's id, so reopening the thread later pastes
       * it like any other message in the history rather than replaying it.
       */
      animate={fresh}
    />
  );
}
