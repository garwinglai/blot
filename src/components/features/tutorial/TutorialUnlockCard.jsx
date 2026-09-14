"use client";

import { motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { TUTORIAL_TASKS, TUTORIAL_TASKS_TITLE } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { TASKS_LAYOUT_ID } from "./TutorialTasksDock";

/**
 * The last thing in the walkthrough: the three choices that end it, shown while
 * chat is still shut. Picking one marks the task, which finishes the last step
 * and unlocks chat.
 *
 * ⚠️ On unlock it does not disappear, it travels. This card and TutorialTasksDock
 * share a `layoutId`, so the browser animates this box up to its new home above
 * the composer instead of one card vanishing and an unrelated one appearing.
 * Two elements sharing a layoutId must never both be mounted, which is why this
 * returns null once the dock takes over.
 */
export default function TutorialUnlockCard() {
  const { active, tasks, markTask } = useTutorial();
  /**
   * ⚠️ Every choice is offered, even one the account cannot do yet.
   * `useTutorialTasks` filters "analyze a campaign" off an account with none,
   * which is right for the checklist above the composer but wrong here: someone
   * who skipped Meta still needs to be told why it is unavailable.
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
      {/* Picking a row finishes the last step, which ends the walkthrough, opens
          the chat and fires the confetti. */}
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
