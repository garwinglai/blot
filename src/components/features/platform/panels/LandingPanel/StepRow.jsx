"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * One step of the three that make up a page read.
 *
 * ⚠️ THE MARK GOES GREEN WHEN ANSWERED, NOT WHEN REQUIRED. Only the URL is actually needed; the
 * product and the objective are optional and Blot runs without them. But an unlabelled dropdown
 * offering "Not for a specific product" tells the owner nothing about what it is FOR or what
 * answering it buys them. Numbering the three, labelling each, and marking the ones they have
 * answered turns two mystery boxes into a short, obviously-finishable form — and makes the value of
 * filling them in visible rather than something they have to be nagged about.
 *
 * The hint under each label is what that answer unlocks, never a scolding for leaving it blank.
 */
export default function StepRow({ index, label, hint, complete, className = "", children }) {
  return (
    <li className={`flex gap-3 ${className}`}>
      <span
        className={`mt-0.5 h-5 w-5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-medium border transition-colors ${
          complete
            // ⚠️ coal, NOT white. sage is a bright fill in BOTH themes, so a
            // white tick on it measures 2.9:1; coal measures 5.0:1. Same rule as
            // apricot and grape — see BUTTON_VARIANTS.
            ? "bg-sage border-sage text-coal"
            : "border-slate/30 text-slate"
        }`}
        aria-hidden="true"
      >
        {complete ? <CheckIcon className="w-3 h-3" strokeWidth={3} /> : index}
      </span>

      {/* ⚠️ THE CONTROL IS PUSHED TO THE BOTTOM (mt-auto) SO SIDE-BY-SIDE STEPS LINE UP. Two steps
          sharing a row have hints of different lengths, so one wraps to two lines and the other to
          one — left to flow, their dropdowns would sit at different heights and the row would read
          as misaligned. */}
      <div className="min-w-0 flex-1 flex flex-col">
        <label className="block text-[12.5px] font-medium text-ink">{label}</label>
        {hint && <p className="text-[11.5px] text-slate leading-snug">{hint}</p>}
        <div className="mt-auto pt-1.5">{children}</div>
      </div>
    </li>
  );
}
