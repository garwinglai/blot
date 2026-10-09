"use client";

import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { CHECKLIST_COPY } from "@/lib/tutorial/tutorialScript";

/** One row of the skip checklist. Pressing it opens the part of Blot it names. */
export default function TutorialChecklistItem({ id, done, onOpen }) {
  const copy = CHECKLIST_COPY.items[id];
  return (
    <li className="border-b border-slate/10 last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors hover:bg-slate/5"
      >
        {done ? (
          <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" aria-hidden="true" />
        ) : (
          <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-slate/40" aria-hidden="true" />
        )}
        <span className="min-w-0">
          <span className={`block text-[12px] font-medium ${done ? "text-slate line-through" : "text-ink"}`}>{copy.title}</span>
          <span className="block text-[11px] leading-snug text-slate">{copy.body}</span>
        </span>
      </button>
    </li>
  );
}
