"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useTutorial } from "@/contexts/TutorialContext";
import { TASK_IDS } from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_STRIP } from "@/lib/tutorial/tutorialScript";
import { TASKS_LAYOUT_ID } from "./TutorialIntroCard";
import TutorialTaskItem from "./TutorialTaskItem";

/**
 * The tutorial's three tasks, stacked above the chat box while it runs.
 *
 * ⚠️ It arrives by moving, not appearing: it shares TASKS_LAYOUT_ID with the
 * intro card's task list, which unmounts in the same commit this mounts.
 *
 * A task ticks on evidence that the work happened (see readTutorialEvidence),
 * never on the press. Skip is in the heading because the owner can leave at any
 * point, and that must never be a hunt.
 *
 * ⚠️ It lands open every time. Persisting a collapse would let one idle click
 * hide the tutorial for good.
 */
export default function TutorialTasksDock() {
  const {
    inTutorial, tasksDone, tasksSkipped, tasksFinished, currentTask, taskConversations, pickTask, chooseMode,
  } = useTutorial();
  const [open, setOpen] = useState(true);
  const done = TASK_IDS.filter((id) => tasksFinished?.[id]).length;

  return (
    <AnimatePresence>
      {inTutorial && (
        <motion.div
          layoutId={TASKS_LAYOUT_ID}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
          className="mb-2 overflow-hidden rounded-lg border border-slate/20 bg-raised/70"
        >
          <motion.div layout="position" className="flex items-center gap-2 pr-2">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="flex flex-1 items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-slate/5"
            >
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate">{TUTORIAL_STRIP.title}</span>
              <span className="text-[11px] tabular-nums text-slate">{TUTORIAL_STRIP.count(done, TASK_IDS.length)}</span>
              {/* Opens upward out of the composer, so "open" points down. */}
              <ChevronDownIcon className={`ml-auto h-3.5 w-3.5 shrink-0 text-slate transition-transform ${open ? "" : "rotate-180"}`} />
            </button>
            <button
              type="button"
              onClick={() => chooseMode("skipped")}
              className="shrink-0 rounded-md px-2 py-1 text-[11px] text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              {TUTORIAL_STRIP.skip}
            </button>
          </motion.div>

          {open && (
            <div className="border-t border-slate/15">
              {TASK_IDS.map((id, i) => (
                <TutorialTaskItem
                  key={id}
                  id={id}
                  index={i}
                  done={Boolean(tasksDone?.[id])}
                  skipped={!tasksDone?.[id] && Boolean(tasksSkipped?.[id])}
                  current={currentTask === id}
                  hasChat={Boolean(taskConversations?.[id])}
                  onPick={pickTask}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
