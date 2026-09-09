"use client";

import { motion } from "motion/react";
import { TUTORIAL_TASKS_TITLE } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialTasks } from "./useTutorialTasks";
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
  const { active } = useTutorial();
  const visible = useTutorialTasks();

  // The dock has it now. See above.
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
      <ol className="mt-2.5 flex flex-col gap-2.5">
        {visible.map((task, i) => (
          <li key={task.id} className="flex gap-2.5">
            <span className="mt-px shrink-0 text-[12px] font-semibold tabular-nums text-plum">
              {i + 1}.
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-ink">{task.title}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{task.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </motion.div>
  );
}
