"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { TASKS_DONE_LABEL, TUTORIAL_TASKS_TITLE } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialTasks } from "./useTutorialTasks";

/**
 * Shared with the preview inside the last tutorial step, so that on unlock the
 * two are one box that moves rather than two that swap. See TutorialUnlockCard.
 *
 * ⚠️ Only one of them may be mounted at a time. Both are driven off the same
 * tutorial state, so they hand over in a single commit and motion measures the
 * old position before it goes.
 */
export const TASKS_LAYOUT_ID = "tutorial-tasks-card";

/**
 * The three things worth doing first, stacked above the composer.
 *
 * ⚠️ This thread only. The caller mounts it exclusively in the "Welcome
 * tutorial" conversation, so New chat stays a clean composer with nothing above
 * it.
 *
 * The dock stays on screen once the last item ticks; the heading turns into a
 * button and the closing word waits to be asked for. See TASKS_DONE_LABEL.
 *
 * Every action lives behind the row's own chevron, collapsed by default, since
 * this is the one screen whose entire job is getting the owner to type
 * something.
 *
 * The prompts fill the composer, they do not send. Each one starts a turn that
 * costs credits and, in the campaign case, produces a plan, so pressing a
 * suggestion is not consent to spend. A row ticks on its `signal`, evidence the
 * work actually happened, never on the send itself.
 */
/**
 * One suggestion, as a single press. Clicking ticks the row and Blot answers in
 * the conversation. See TutorialChoiceMessage.
 *
 * No chevron, because there is nothing to open, only somewhere to go.
 */
function TaskRow({ task, done, onPick }) {
  return (
    <div className="border-b border-slate/15 last:border-b-0">
      <button
        type="button"
        onClick={() => onPick(task)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-slate/5"
      >
        {done ? (
          <CheckCircleIcon className="h-4 w-4 shrink-0 text-plum" />
        ) : (
          <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate/40" />
        )}
        <div className="min-w-0 flex-1">
          <p className={`text-[12px] font-medium ${done ? "text-slate line-through" : "text-ink"}`}>
            {task.title}
          </p>
          <p className="text-[11px] leading-snug text-slate">{task.body}</p>
        </div>
      </button>
    </div>
  );
}

export default function TutorialTasksDock() {
  // ⚠️ `refresh`, not `mutate`. The context renames SWR's mutate on the way out
  // (`refresh: mutate`), and its no-provider fallback only defines `refresh`.
  const { tasks, refresh, markTask, finaleShown, showFinale } = useTutorial();

  // "Analyze a campaign you are running" is not advice for someone with no
  // campaigns. See useTutorialTasks for how that is decided; the rule is shared
  // with the preview inside the last tutorial step.
  const visible = useTutorialTasks();
  const remaining = visible.filter((t) => !tasks?.[t.signal]).length;
  const allDone = remaining === 0;

  /**
   * ⚠️ Two of these three finish server-side, where this tree cannot hear it:
   * `first_campaign_created` and `campaign_analyzed` land during work the owner
   * is watching happen elsewhere, in the campaign panel. TutorialContext stops
   * polling once the tutorial completes, which is exactly when this dock starts
   * mattering, so it polls on its own here instead of reviving the context's
   * poll app-wide.
   */
  useEffect(() => {
    if (allDone) return undefined;
    const id = setInterval(() => refresh(), 15000);
    return () => clearInterval(id);
  }, [allDone, refresh]);

  /**
   * ⚠️ Lands open every time. Persisting the collapse would let one idle click
   * leave the dock collapsed forever after, including on the visit right after
   * the tour where these three items are the entire point of the screen.
   */
  const [open, setOpen] = useState(true);

  return (
    <AnimatePresence>
      {/* Leaves on the press (showFinale), not on the third tick, so the record of
          what the owner did stays up until they ask for the ending. */}
      {visible.length > 0 && !finaleShown && (
        <motion.div
          layoutId={TASKS_LAYOUT_ID}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
          className="mb-2 overflow-hidden rounded-lg border border-slate/20 bg-raised/70"
        >
          {/* ⚠️ `pr-2.5` is the ring's clearance, not a spacing choice. The dock is
              `overflow-hidden`, and the glow spills 3px and blurs 6, so anything
              less than 9px here clips the halo flat against the right edge. */}
          <motion.div layout="position" className="flex items-center gap-2 pr-2.5">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="flex flex-1 items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-slate/5"
            >
              <span className="flex-1 text-[11px] font-medium uppercase tracking-wide text-slate">
                {open || allDone
                  ? TUTORIAL_TASKS_TITLE
                  : `${remaining} suggested ${remaining === 1 ? "thing" : "things"} to try`}
              </span>
              {/* Flipped from the usual convention: this strip opens upward out of
                  the composer, so pointing up for "open" reads backwards here. */}
              <ChevronDownIcon
                className={`h-3.5 w-3.5 shrink-0 text-slate transition-transform ${open ? "" : "rotate-180"}`}
              />
            </button>

            {/* Sits in the heading rather than under the rows, since it is about
                the whole list, not a fourth item in it.

                ⚠️ `rounded-md` on the wrapper as well as the button. The ring is
                positioned against this box and takes `border-radius: inherit`,
                so without a radius on the positioned parent it paints a
                sharp-cornered rectangle behind a rounded button. Same trap
                RailRow documents. */}
            {allDone && (
              <div className="relative shrink-0 rounded-md">
                {/* The walkthrough's own "go here next" ring (see tutorial-glow-ring
                    in globals.css), not a new signal invented for this button.

                    ⚠️ Only reads behind an opaque fill. The ring paints across its
                    whole box and washes a translucent button instead of haloing
                    it, which is why this is solid plum rather than a tint. */}
                {!finaleShown && <span className="tutorial-glow-ring" aria-hidden="true" />}
                <button
                  type="button"
                  onClick={showFinale}
                  disabled={finaleShown}
                  className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    finaleShown
                      ? "text-slate"
                      : "bg-plum text-on-plum hover:bg-plum/90"
                  }`}
                >
                  <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {TASKS_DONE_LABEL}
                </button>
              </div>
            )}
          </motion.div>

          {open && (
            <div className="border-t border-slate/15">
              {visible.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  done={Boolean(tasks?.[task.signal])}
                  onPick={markTask ? (t) => markTask(t.signal) : undefined}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
