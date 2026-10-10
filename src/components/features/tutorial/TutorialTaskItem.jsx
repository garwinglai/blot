"use client";

import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { TUTORIAL_STRIP, TUTORIAL_TASK_COPY } from "@/lib/tutorial/tutorialScript";

/**
 * One task in the strip above the chat box. Pressing it starts the task in a
 * chat of its own, or reopens that chat once it has one (pickTask reuses it).
 *
 * ⚠️ A finished task with a chat stays a button, back to where the work is. One
 * with no chat (skipped before it began) is a record, since pressing it would
 * start a task the owner already set aside.
 */
export default function TutorialTaskItem({ id, index, done, skipped, current, hasChat, onPick }) {
  const copy = TUTORIAL_TASK_COPY[id];
  const closed = (done || skipped) && !hasChat;

  return (
    <button
      type="button"
      onClick={() => onPick(id)}
      disabled={closed}
      className="flex w-full items-center gap-2.5 border-b border-slate/15 px-3 py-2 text-left transition-colors last:border-b-0 enabled:hover:bg-slate/5 disabled:cursor-default"
    >
      {done ? (
        <CheckCircleIcon className="h-4 w-4 shrink-0 text-plum" aria-hidden="true" />
      ) : (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate/40 text-[10px] tabular-nums text-slate">
          {index + 1}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block text-[12px] font-medium ${done || skipped ? "text-slate line-through" : "text-ink"}`}>{copy.title}</span>
        <span className="block text-[11px] leading-snug text-slate">{copy.body}</span>
      </span>
      {skipped && <span className="shrink-0 text-[10px] text-slate">{TUTORIAL_STRIP.skipped}</span>}
      {current && !done && !skipped && (
        <span className="shrink-0 rounded-full bg-plum/10 px-2 py-0.5 text-[10px] font-medium text-plum">
          {TUTORIAL_STRIP.inProgress}
        </span>
      )}
    </button>
  );
}
