"use client";

import { ArrowLeftIcon } from "@heroicons/react/24/outline";

/**
 * The way back to the report, from the signup step.
 *
 * ⚠️ IT SITS ON THE PANEL HALF, NOT OVER THE FORM. It returns you to the
 * analysis, and the analysis is what this column was showing a moment ago, so
 * the control belongs on the half it is undoing. Over the form it read as a way
 * to abandon signing up, and it forced a strip of chrome above SignupForm that
 * broke the form's own full-height centering.
 *
 * ⚠️ ABSOLUTE, SO ProofColumn'S LAYOUT IS UNTOUCHED. That column is measured to
 * end level with the form beside it and its comments warn that one more line
 * pushes the stats row off the bottom. An overlay costs it nothing, and the
 * top-left corner is empty at every width (its heading is centred).
 *
 * ⚠️ NO BACKDROP, ON PURPOSE. It sits over `bg-sand` in the column's own top
 * padding, above the headline and clear of the tile wall, so there is nothing
 * behind it to separate from.
 */
export default function SignupBackLink({ onBack }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="absolute left-6 top-6 z-10 hidden items-center gap-1.5 rounded-md px-1 py-1 text-sm text-slate transition-colors hover:text-ink lg:flex xl:left-10"
    >
      <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
      Back to my analysis
    </button>
  );
}
