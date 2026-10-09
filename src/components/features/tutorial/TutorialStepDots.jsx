"use client";

import { TASK_IDS } from "@/lib/tutorial/tutorialSteps";
import { useTutorial } from "@/contexts/TutorialContext";

/** One dot per tutorial task, filled once that task is done or set aside. */
export default function TutorialStepDots() {
  const { tasksFinished } = useTutorial();
  const done = TASK_IDS.filter((id) => tasksFinished?.[id]).length;

  return (
    <span className="flex shrink-0 items-center gap-1" role="img" aria-label={`${done} of ${TASK_IDS.length} done`}>
      {TASK_IDS.map((id) => (
        <span
          key={id}
          aria-hidden="true"
          className={`h-[7px] w-[7px] shrink-0 rounded-full transition-colors duration-300 ${tasksFinished?.[id] ? "bg-plum" : "bg-slate/25"}`}
        />
      ))}
    </span>
  );
}
