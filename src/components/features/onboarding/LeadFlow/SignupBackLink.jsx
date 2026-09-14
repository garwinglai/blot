"use client";

import { ArrowLeftIcon } from "@heroicons/react/24/outline";

/**
 * The way back to the report, from the signup step.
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
