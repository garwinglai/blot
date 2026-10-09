"use client";

import { useTutorial } from "@/contexts/TutorialContext";
import { TUTORIAL_TASK_CHAT } from "@/lib/tutorial/tutorialScript";
import TutorialSpeaker from "./TutorialSpeaker";
import { useTaskChatPreparing } from "./useTaskChatPreparing";
import TutorialAdTask from "./TutorialAdTask";
import TutorialAnalysisTask from "./TutorialAnalysisTask";
import TutorialCampaignTask from "./TutorialCampaignTask";

const TASKS = { ad: TutorialAdTask, analysis: TutorialAnalysisTask, campaign: TutorialCampaignTask };

/**
 * The top of a tutorial task's own chat: the task's card, drawn from which task
 * the chat belongs to rather than from a saved message, so it is there the
 * moment the chat opens (see pickTask). The tutorial's thread does the same with
 * its intro (TutorialTranscript).
 *
 * `metaTask` is the chat's own `tutorial_task`, for a chat the progress no longer
 * names (the tutorial finished, or another device). The card types out only in
 * the session that opened the chat.
 *
 * ⚠️ A LOADING ROW UNTIL THE SERVER HAS MADE THE CHAT. It opens before the row
 * exists (see pickTask), and the card's buttons send into it, so they wait.
 */
export default function TutorialTaskChatPrelude({ conversationId, metaTask = null }) {
  const { taskConversations, freshChoiceIds } = useTutorial();
  const preparing = useTaskChatPreparing(conversationId);
  const task = Object.keys(taskConversations).find((k) => taskConversations[k] === conversationId) || metaTask;
  const Task = TASKS[task];
  if (!Task) return null;
  return (
    <div className="py-3">
      {preparing ? (
        <TutorialSpeaker>
          <p role="status" className="flex items-center gap-2 text-[15px] leading-relaxed text-slate">
            <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-plum/30 border-t-plum" aria-hidden="true" />
            {TUTORIAL_TASK_CHAT.preparing}
          </p>
        </TutorialSpeaker>
      ) : (
        <Task animate={Boolean(freshChoiceIds?.has(conversationId))} />
      )}
    </div>
  );
}
