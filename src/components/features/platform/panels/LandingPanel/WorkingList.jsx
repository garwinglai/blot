"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * What the page already does well.
 *
 * ⚠️ FIRST AND OPEN, WHICH REVERSES THE EARLIER CALL. It was collapsed below the findings on the
 * reasoning that nobody opens an audit to read praise — true, but it made the report a list of
 * complaints, and an owner who cannot see what is working will "fix" it while acting on the rest.
 * The problem was never that this came first, it was that it arrived as five sentences of prose.
 * Ticks and short lines cost about a centimetre and read in one pass.
 *
 * ⚠️ NO COUNT IN THE HEADING. "Already working (2)" beside "5 to change" turns the section into a
 * scoreline, and a page with one strength and one problem is not a page that is half right.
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
