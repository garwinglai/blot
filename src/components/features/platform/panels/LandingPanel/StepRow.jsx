"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * One step of the three that make up a page read.
 *
 * The mark goes green when a step is answered, not when it is required. Only the URL is needed.
 * The product and objective are optional, and marking them shows what answering buys.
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

      {/* mt-auto pushes the control to the bottom so side-by-side steps with hints of different
          lengths keep their dropdowns aligned. */}
      <div className="min-w-0 flex-1 flex flex-col">
        <label className="block text-[12.5px] font-medium text-ink">{label}</label>
        {hint && <p className="text-[11.5px] text-slate leading-snug">{hint}</p>}
        <div className="mt-auto pt-1.5">{children}</div>
      </div>
    </li>
  );
}
