"use client";

import { useState } from "react";
import { CHALLENGE } from "@/content/landing-v2";
import { SelectableChip } from "@/components/ui";
import { fillAmounts, refundByPlan, DEFAULT_CHALLENGE_PLAN } from "./challengeAmounts";

const { modal } = CHALLENGE;

// The whole offer on ONE screen: the promise, the money, what to do, the small
// print. It used to be five numbered rules and a second table of "how we check",
// which was accurate and scrolled — and a refund promise you have to scroll
// stops reading as a simple deal.
//
// Nothing here is a table any more. Both tables were two columns of name and
// meaning, and the names were doing no work the sentences didn't already do.
export default function ChallengeDetails() {
  const interval = modal.interval;
  // The picked plan reaches the steps too, so the ad-spend line quotes the floor
  // for the plan on screen instead of both plans' floors joined by an "or".
  const [planId, setPlanId] = useState(DEFAULT_CHALLENGE_PLAN);
  const plans = refundByPlan(interval);
  const picked = plans.find((plan) => plan.id === planId) || plans[0];
  const fill = (text) => fillAmounts(text, interval, picked?.id);

  return (
    <div>
      {/* A size smaller on a phone. 15px is the right size to read this at, but
          it costs a line per paragraph on a 375px screen, and the last of the
          small print falling below the fold costs more than a point of type. */}
      <p className="text-sm leading-relaxed text-ink sm:text-[0.9375rem]">
        {fill(modal.promise)}
      </p>

      {/* One row. Pick a plan on the left, read what comes back on the right —
          the switch and the number it changes belong on the same line, and
          stacking them cost a third of the screen this modal has to fit in.
          flex-wrap is the phone escape hatch, not the layout. */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-sand px-3.5 py-3">
        <div className="flex gap-2" role="group" aria-label={modal.planPickerLabel}>
          {plans.map((plan) => (
            <SelectableChip
              key={plan.id}
              label={plan.label}
              selected={plan.id === picked?.id}
              onClick={() => setPlanId(plan.id)}
            />
          ))}
        </div>

        {/* Label small, number big. Both have to clear the chips on one line at
            375px or the row wraps and costs a line it doesn't earn. */}
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="text-xs text-slate">{modal.refundLabel}</span>
          {/* The largest thing on the screen. It is the number the whole offer
              turns on. */}
          <span className="text-xl font-semibold text-ink">{picked?.amount}</span>
        </div>
      </div>

      {/* The heading carries its own condition. "All three required" as a fourth
          line under three numbered steps read as a fourth step. */}
      <div className="mt-4 flex items-baseline justify-between gap-3">
        <p className="text-base font-semibold text-ink">{modal.stepsLabel}</p>
        <p className="whitespace-nowrap text-xs text-slate">{modal.stepsNote}</p>
      </div>
      {/* An ol, so the count is in the markup rather than only in the ink. The
          numerals are drawn by hand because a native marker can't hold the
          hanging indent the wrapped second line needs. */}
      <ol className="mt-2 space-y-1.5">
        {modal.steps.map((step, index) => (
          <li
            key={step}
            className="flex gap-2.5 text-sm leading-relaxed text-ink/80 sm:text-[0.9375rem]"
          >
            <span className="shrink-0 font-semibold text-ink">{index + 1}.</span>
            <span>{fill(step)}</span>
          </li>
        ))}
      </ol>

      {/* The small print, labelled. Four flat gray sentences meant finding the
          one you cared about took reading all four; the label on the left is the
          whole fix, and it costs nothing in height because the text sets beside
          it rather than under it.

          A definition list, because that is what this is. The label column is
          fixed so the three answers start on the same line as each other — a
          column that sized to its own words would stagger them.

          Side by side only where there's width for it. A 6.5rem label column out
          of a 375px screen leaves the answer a gutter to wrap in, so on a phone
          the label sits above its line instead, which is both shorter and easier
          to read. */}
      <dl className="mt-4 space-y-1.5 border-t border-ink/10 pt-3 sm:space-y-2">
        {modal.disclaimers.map((note) => (
          <div key={note.label} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <dt className="shrink-0 text-xs font-semibold leading-snug text-ink sm:w-[6.5rem] sm:leading-relaxed">
              {note.label}
            </dt>
            <dd className="flex-1 text-xs leading-snug text-slate sm:leading-relaxed">
              {fill(note.text)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
