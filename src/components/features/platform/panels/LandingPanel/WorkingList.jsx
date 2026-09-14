"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * What the page already does well. Shown open, before the findings, as short ticked lines, so an
 * owner does not "fix" what is working while acting on the rest.
 *
 * No count in the heading. Beside the findings count it would read as a scoreline.
 */
export default function WorkingList({ items = [] }) {
  if (!items.length) return null;

  return (
    <section>
      <h3 className="text-[13px] font-semibold text-ink uppercase tracking-wide mb-2">
        What is working
      </h3>
      <ul className="space-y-1.5">
        {items.map((w, i) => (
          <li key={i} className="flex gap-2 text-[13.5px] text-ink/80 leading-snug">
            <CheckIcon className="w-3.5 h-3.5 text-sage-deep shrink-0 mt-0.5" />
            <span>{w}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
