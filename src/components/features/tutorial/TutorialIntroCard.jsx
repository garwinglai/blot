"use client";

import { motion } from "motion/react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { TASK_IDS } from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_INTRO, TUTORIAL_TASK_COPY } from "@/lib/tutorial/tutorialScript";
import IntroMetaButton from "./IntroMetaButton";

/**
 * Shared with the strip above the chat box (TutorialTasksDock) and the tips
 * checklist (TutorialChecklist), so a pick flies the list down and a Skip flies
 * it up to the top right. When a task is picked this card unmounts and the strip mounts in the same commit, so motion moves the
 * list down into place instead of one box vanishing and another appearing.
 * Two elements with this id must never both be mounted.
 */
export const TASKS_LAYOUT_ID = "tutorial-tasks-card";

const EASE = { duration: 0.45, ease: [0.25, 0.1, 0.25, 1] };

/**
 * Connect Meta on top, then the three tasks. Picking one starts the tutorial at
 * that task (pickTask), so there is no Start button: they are already in it.
 */
export default function TutorialIntroCard() {
  const { chooseMode, pickTask } = useTutorial();

  return (
    <div className="mt-4 flex flex-col gap-4">
      <IntroMetaButton />

      <div className="flex flex-col gap-2">
        <span className="text-[12px] text-slate">{TUTORIAL_INTRO.pick}</span>
        <motion.div
          layoutId={TASKS_LAYOUT_ID}
          transition={EASE}
          className="overflow-hidden rounded-xl border border-slate/25 bg-raised"
        >
          {TASK_IDS.map((id, i) => (
            <motion.button
              key={id}
              type="button"
              layout="position"
              onClick={() => pickTask(id)}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate/10 ${i > 0 ? "border-t border-slate/15" : ""}`}
            >
              <span className="text-[12px] font-medium tabular-nums text-slate">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{TUTORIAL_TASK_COPY[id].title}</span>
                <span className="block text-[12px] text-slate">{TUTORIAL_TASK_COPY[id].body}</span>
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
            </motion.button>
          ))}
        </motion.div>
      </div>

      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => chooseMode("skipped")}>
          {TUTORIAL_INTRO.skip}
        </Button>
      </div>
    </div>
  );
}
