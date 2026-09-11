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
 * two are ONE box that moves rather than two that swap. See TutorialUnlockCard.
 *
 * ⚠️ ONLY ONE OF THEM MAY BE MOUNTED AT A TIME. Both are driven off the same
 * tutorial state (`active` there, `composerLocked` here, and composerLocked IS
 * tutorialActive), so they hand over in a single commit and motion measures the
 * old position before it goes.
 */
export const TASKS_LAYOUT_ID = "tutorial-tasks-card";

/**
 * The three things worth doing first, stacked above the composer.
 *
 * ⚠️ THIS THREAD ONLY. The caller mounts it exclusively in the "Welcome
 * tutorial" conversation, so New chat is a clean composer with nothing above it.
 * A permanent to-do list over every chat would be the floating checklist again,
 * which is the thing this project deleted.
 *
 * ⚠️ THE DOCK STAYS WHEN THE LAST ONE TICKS, AND USED TO LEAVE. It vanished on
 * the third tick and dropped the congratulations into the transcript at the same
 * moment — so the record of what the owner had just done disappeared underneath a
 * summary of it, arriving on top of whatever they were reading. The heading turns
 * into a button instead, and the closing word waits to be asked for. Owner's call
 * 2026-09-10. See TASKS_DONE_LABEL.
 *
 * ⚠️ EVERY ACTION LIVES BEHIND THE ROW'S OWN CHEVRON. Expanded by default, three
 * rows of title, body, steps and buttons pushed the composer most of the way
 * down the screen — on the one screen whose entire job is getting the owner to
 * type something. Collapsed, the dock is a list of names and the actions are one
 * click away.
 *
 * ⚠️ THE PROMPTS FILL THE COMPOSER, THEY DO NOT SEND. Every one of them starts a
 * turn that costs credits and, in the campaign case, produces a plan. Pressing a
 * suggestion is not consent to spend, and the owner should see the words before
 * they go. `stampOnSend` is what ticks the item afterwards — see the panel.
 */
/**
 * One suggestion, as a single press.
 *
 * ⚠️ IT USED TO EXPAND AND THAT WAS THE WRONG PLACE FOR THE ANSWER. Each row
 * opened a drawer of steps and a prompt button, so the explanation lived in a
 * strip above the composer, in 11px grey, competing with the chat it was telling
 * people to use. Clicking now ticks the row and Blot answers IN THE CONVERSATION,
 * where it can take the room it needs and stays in the transcript afterwards.
 * Owner's call 2026-09-10. See TutorialChoiceMessage.
 *
 * ⚠️ NO CHEVRON, BECAUSE THERE IS NOTHING TO OPEN. A disclosure arrow on a row
 * that navigates instead of expanding is a promise about what the click does,
 * and it would be the wrong one.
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
  // ⚠️ `refresh`, NOT `mutate`. The context renames SWR's mutate on the way out
  // (`refresh: mutate`) and its no-provider fallback only defines `refresh` — so
  // destructuring `mutate` here silently yielded undefined and this poll threw a
  // TypeError every 15 seconds instead of revalidating anything.
  const { tasks, refresh, markTask, finaleShown, showFinale } = useTutorial();

  // "Analyze a campaign you are running" is not advice for someone with no
  // campaigns. It appears when they have one, which is also when it becomes the
  // most valuable of the three. See useTutorialTasks for how that is decided —
  // the rule is shared with the preview inside the last tutorial step.
  const visible = useTutorialTasks();
  const remaining = visible.filter((t) => !tasks?.[t.signal]).length;
  const allDone = remaining === 0;

  /**
   * ⚠️ TWO OF THESE THREE FINISH SERVER-SIDE, WHERE THIS TREE CANNOT HEAR IT.
   * `first_campaign_created` is a campaign_plans row existing and
   * `campaign_analyzed` is an analysis having run — both land during work the
   * owner is watching happen somewhere else, in the campaign panel. TutorialContext
   * stops polling the moment the tutorial completes (deliberately: nothing else
   * needs it), which is exactly when this dock starts mattering, so a finished plan
   * sat here unticked until the window happened to lose and regain focus.
   *
   * ⚠️ SCOPED TO THIS COMPONENT RATHER THAN TURNING THE CONTEXT'S POLL BACK ON.
   * The context is mounted app-wide; the dock is mounted only in the welcome
   * tutorial's thread and only until the last item ticks. Polling here costs
   * nothing anywhere else and stops on its own.
   */
  useEffect(() => {
    if (allDone) return undefined;
    const id = setInterval(() => refresh(), 15000);
    return () => clearInterval(id);
  }, [allDone, refresh]);

  /**
   * ⚠️ IT LANDS OPEN, EVERY TIME, AND THE COLLAPSE IS NOT REMEMBERED. It used to
   * persist to localStorage, which sounds helpful and is not: collapsing it once
   * while poking around meant it arrived collapsed forever after, including on
   * the run that actually matters — the one right after the tour, where these
   * three items are the entire point of the screen. A collapsed row is easy to
   * ignore, and ignoring it is the one outcome this exists to prevent. Collapsing
   * still works, it just does not outlive the visit.
   */
  const [open, setOpen] = useState(true);

  return (
    <AnimatePresence>
      {/* ⚠️ IT LEAVES ON THE PRESS, NOT ON THE THIRD TICK, AND THE DIFFERENCE IS
          the whole reason it was made to stay. Vanishing when the last row ticked
          took the record of what the owner had done out from under them at the
          same moment the summary arrived. Vanishing when they ask for the ending
          is the list getting out of the way of the thing they asked for — and the
          closing word replaces it in the transcript below. Owner's call
          2026-09-10. */}
      {visible.length > 0 && !finaleShown && (
        <motion.div
          layoutId={TASKS_LAYOUT_ID}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
          className="mb-2 overflow-hidden rounded-lg border border-slate/20 bg-raised/70"
        >
          {/* ⚠️ `pr-2.5` IS THE RING'S CLEARANCE, NOT A SPACING CHOICE. The dock is
              `overflow-hidden` (the layout animation and the exit collapse both
              need it), and the glow spills 3px and blurs 6 — so anything less
              than 9px here clips the halo flat against the right edge. */}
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
              {/* ⚠️ FLIPPED. It pointed up when the menu was open, which is the
                  convention for "press to collapse" and reads backwards on a strip
                  that opens UPWARD out of the composer. Owner's call 2026-09-10. */}
              <ChevronDownIcon
                className={`h-3.5 w-3.5 shrink-0 text-slate transition-transform ${open ? "" : "rotate-180"}`}
              />
            </button>

            {/* ⚠️ THE ONE THING LEFT TO PRESS, AND IT ONLY EXISTS ONCE THERE IS
                NOTHING ELSE. It sits in the heading rather than under the rows
                because it is about the list, not a fourth item in it. Pressed, it
                stays as a ticked label: the tour is over and re-announcing it
                would be the congratulations arriving twice.

                ⚠️ `rounded-md` ON THE WRAPPER AS WELL AS ON THE BUTTON. The ring
                is positioned against this box and takes `border-radius: inherit`,
                so without a radius on the POSITIONED PARENT it paints a
                sharp-cornered rectangle behind a rounded button. Same trap
                RailRow documents. */}
            {allDone && (
              <div className="relative shrink-0 rounded-md">
                {/* ⚠️ THE WALKTHROUGH'S OWN "GO HERE NEXT" SIGNAL, NOT A NEW ONE.
                    The same ring lights every row the tour is waiting on, so a
                    second kind of flash invented for this one button would be a
                    new thing to learn at the very end of learning things. It
                    carries the plum/apricot/grape gradient and survives reduced
                    motion as a still glow. See tutorial-glow-ring in globals.css.

                    ⚠️ IT ONLY READS BEHIND AN OPAQUE FILL. The ring paints across
                    its whole box, so over a translucent button it washes the
                    label instead of haloing it — which is why this is the solid
                    plum rather than the plum/10 tint it started as. */}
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
