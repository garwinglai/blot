"use client";

import { motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { TUTORIAL_TASKS, TUTORIAL_TASKS_TITLE } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { TASKS_LAYOUT_ID } from "./TutorialTasksDock";

/**
 * The last thing in the walkthrough: what to do first, shown while chat is still
 * shut.
 *
 * ⚠️ A PREVIEW, WITH NO BUTTONS, ON PURPOSE. The same three items get real
 * controls above the composer the moment chat opens (TutorialTasksDock). Giving
 * them working "use this prompt" buttons here would fill a composer nobody can
 * send from, which reads as broken. Here they answer "what is this for"; there
 * they are a checklist.
 *
 * ⚠️ THE UNLOCK ITSELF IS NOT A BUTTON HERE, AND THAT IS THE WHOLE POINT. It is
 * the composer, glowing, waiting to be clicked — so the gate comes off exactly
 * where the owner is about to start typing rather than somewhere up the page.
 * See ChatInputLockOverlay.
 *
 * ⚠️ ON UNLOCK IT DOES NOT DISAPPEAR, IT TRAVELS. This card and the dock share a
 * `layoutId`, so when the gate comes off the browser animates this box up to its
 * new home above the composer instead of one card vanishing and an unrelated one
 * appearing. That movement is the explanation: the owner watches the list they
 * just read arrive exactly where they will need it, and never has to wonder
 * where it went.
 *
 * ⚠️ WHICH IS WHY IT RETURNS NULL RATHER THAN RENDERING A FINISHED STATE. Two
 * elements sharing a layoutId must never be mounted at once — the animation has
 * nothing to travel between if the origin is still sitting there.
 */
export default function TutorialUnlockCard() {
  const { active, tasks, markTask } = useTutorial();
  /**
   * ⚠️ EVERY CHOICE IS OFFERED, EVEN ONE THE ACCOUNT CANNOT DO. `useTutorialTasks`
   * filters "analyze a campaign" off an account with none, which is right for the
   * checklist above the composer but wrong here: somebody who skipped Meta still
   * has to be told why analysis is not available, and a silently missing third
   * option leaves them wondering what it was. The guidance block answers it.
   */
  const all = TUTORIAL_TASKS;

  // The dock has it now, and two elements sharing a layoutId must never both be
  // mounted or the animation has nothing to travel between. See above.
  if (!active) return null;

  return (
    <motion.div
      layoutId={TASKS_LAYOUT_ID}
      transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
      className="mt-3 overflow-hidden rounded-xl border border-slate/25 bg-raised p-4"
    >
      <motion.p
        layout="position"
        className="text-[12px] font-medium uppercase tracking-wide text-slate"
      >
        {TUTORIAL_TASKS_TITLE}
      </motion.p>
      {/* ⚠️ BUTTONS, NOT A PREVIEW. This card used to be a read-only list beside a
          glowing composer, because the gate came off by clicking the composer
          itself. The gate now comes off by PICKING one of these, so each row has
          to be pressable. Picking finishes the last step, which ends the
          walkthrough, which opens the chat and fires the confetti. */}
      <div className="mt-2.5 flex flex-col gap-1.5">
        {all.map((task) => {
          const picked = Boolean(tasks?.[task.signal]);
          return (
            <button
              key={task.id}
              type="button"
              onClick={() => markTask(task.signal)}
              aria-pressed={picked}
              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                picked
                  ? "border-plum/30 bg-plum/5 text-slate"
                  : "border-slate/25 bg-paper text-ink hover:border-plum/50"
              }`}
            >
              {picked ? (
                <CheckCircleIcon className="h-4.5 w-4.5 shrink-0 text-plum" />
              ) : (
                <span className="h-4.5 w-4.5 shrink-0 rounded-full border border-slate/40" />
              )}
              <span className="min-w-0">
                <span className={`block text-sm font-medium ${picked ? "line-through" : ""}`}>
                  {task.choice}
                </span>
                <span className="block text-[12px] text-slate">{task.body}</span>
              </span>
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
