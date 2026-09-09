"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { TUTORIAL_TASKS_TITLE } from "@/lib/tutorial/tutorialScript";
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
 * ⚠️ THE WHOLE DOCK LEAVES WHEN THE LAST ONE TICKS. Three struck-through rows
 * that stay forever are clutter attached to work already finished.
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
function TaskRow({ task, done, onPrompt }) {
  const [open, setOpen] = useState(false);

  /**
   * ⚠️ FINISHING A TASK CLOSES IT. "Copy an ad" carries three steps, and leaving
   * them open after it is done means the tallest row on screen is the one with
   * nothing left to do in it. Reopening still works — the chevron does not go
   * away when the task is finished, because "what did that involve again" is a
   * fair question after the fact.
   */
  useEffect(() => {
    if (done) setOpen(false);
  }, [done]);

  const hasBody = Boolean(task.steps || task.prompt);

  return (
    <div className="border-b border-slate/15 last:border-b-0">
      <button
        type="button"
        onClick={() => hasBody && setOpen((o) => !o)}
        aria-expanded={hasBody ? open : undefined}
        disabled={!hasBody}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-slate/5 disabled:hover:bg-transparent"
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
          {!done && !open && <p className="text-[11px] leading-snug text-slate">{task.body}</p>}
        </div>
        {hasBody && (
          <ChevronDownIcon
            className={`h-3.5 w-3.5 shrink-0 text-slate transition-transform ${open ? "rotate-180" : ""}`}
          />
        )}
      </button>

      {open && hasBody && (
        <div className="px-3 pb-2.5 pl-9">
          {!done && <p className="text-[11px] leading-snug text-slate">{task.body}</p>}
          {task.steps && (
            <ol className="mt-1 text-[11px] leading-relaxed text-slate">
              {task.steps.map((s, i) => (
                <li key={s}>{i + 1}. {s}</li>
              ))}
            </ol>
          )}
          {task.prompt && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPrompt(task.prompt)}
                className="shrink-0 rounded-md border border-plum/40 px-2 py-1 text-[11px] font-medium text-plum hover:bg-plum/10 transition-colors"
              >
                {task.promptLabel}
              </button>
              {/* ⚠️ THE ACTUAL WORDS, NOT A DESCRIPTION OF THEM. The button writes
                  into the composer on the owner's behalf, and a button that types
                  something you have not read is the kind of thing people stop
                  pressing. Showing it also makes the trailing "@" visible, so the
                  product picker opening is expected rather than startling. */}
              <span className="min-w-0 flex-1 truncate text-[11px] italic text-slate" title={task.prompt}>
                {task.prompt}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function TutorialTasksDock({ onPrompt }) {
  // ⚠️ `refresh`, NOT `mutate`. The context renames SWR's mutate on the way out
  // (`refresh: mutate`) and its no-provider fallback only defines `refresh` — so
  // destructuring `mutate` here silently yielded undefined and this poll threw a
  // TypeError every 15 seconds instead of revalidating anything.
  const { tasks, refresh } = useTutorial();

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
      {!allDone && visible.length > 0 && (
        <motion.div
          layoutId={TASKS_LAYOUT_ID}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
          className="mb-2 overflow-hidden rounded-lg border border-slate/20 bg-raised/70"
        >
          <motion.button
            layout="position"
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-slate/5"
          >
            <span className="flex-1 text-[11px] font-medium uppercase tracking-wide text-slate">
              {open
                ? TUTORIAL_TASKS_TITLE
                : `${remaining} suggested ${remaining === 1 ? "thing" : "things"} to try`}
            </span>
            <ChevronDownIcon
              className={`h-3.5 w-3.5 shrink-0 text-slate transition-transform ${open ? "rotate-180" : ""}`}
            />
          </motion.button>

          {open && (
            <div className="border-t border-slate/15">
              {visible.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  done={Boolean(tasks?.[task.signal])}
                  onPrompt={onPrompt}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
