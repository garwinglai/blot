"use client";

import { ArrowRightIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";

/**
 * One "go here" button on the tour, carrying its own checkbox.
 *
 * A ticked step stays clickable. The checkbox is a record of where the user has
 * been, not a lock on the door — coming back to Products after adding one is
 * the normal thing to want.
 */
export default function StepAction({ label, completed, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      // font-medium so the actions sit ABOVE the description they follow in the
      // hierarchy: the sentence explains, the button is the thing to do.
      className={`group inline-flex items-center gap-2 rounded-full border pl-2.5 pr-3 py-1 text-[13px] font-medium transition-colors
        focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none ${
          completed
            ? "border-plum/30 bg-plum/5 text-plum hover:bg-plum/10"
            : "border-slate/25 text-ink hover:border-plum/50 hover:text-plum hover:bg-grape/5"
        }`}
    >
      {completed ? (
        <CheckCircleSolid className="w-4 h-4 shrink-0 text-plum" />
      ) : (
        <CheckCircleIcon className="w-4 h-4 shrink-0 text-slate/40 group-hover:text-plum/60 transition-colors" />
      )}
      {label}
      <ArrowRightIcon className="w-3 h-3 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}
