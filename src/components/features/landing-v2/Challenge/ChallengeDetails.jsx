"use client";

import { useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { CHALLENGE } from "@/content/landing-v2";
import { SelectableChip } from "@/components/ui";
import { fillAmounts, refundByPlan, DEFAULT_CHALLENGE_PLAN } from "./challengeAmounts";

const { modal } = CHALLENGE;

// "All four required" counts the list rather than trusting a second string to
// stay in step with it. Spelled out, because a numeral beside a numbered list
// reads as one of the numbers.
const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six"];
const countWord = (n) => COUNT_WORDS[n] || String(n);

// Four things, in the order someone decides in: what the deal is, what comes
// back, what they have to do, and then the terms behind a press.
//
// It used to be five numbered rules and a second table of "how we check" — all
// true, all on screen, and a refund promise you have to read for a minute stops
// reading as a simple deal. Nothing here is a table any more either: both were
// two columns of name and meaning, and the names did no work the sentences
// didn't already do.
export default function ChallengeDetails() {
  const interval = modal.interval;
  // The picked plan reaches the steps too, so the ad-spend line quotes the floor
  // for the plan on screen instead of both plans' floors joined by an "or".
  const [planId, setPlanId] = useState(DEFAULT_CHALLENGE_PLAN);
  const [showTerms, setShowTerms] = useState(false);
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
        <p className="whitespace-nowrap text-xs text-slate">
          {modal.stepsNote.replace("{count}", countWord(modal.steps.length))}
        </p>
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

      {/* Closed, not hidden. The steps are what someone decides on; the terms are
          what they check afterwards, and on screen by default they doubled the
          length of the thing that sells the offer.

          A real button with aria-expanded and aria-controls, not a styled div —
          this opens the conditions of a refund, so it has to be reachable by
          keyboard and announced as what it is. */}
      <div className="mt-4 border-t border-ink/10 pt-3">
        <button
          type="button"
          onClick={() => setShowTerms((open) => !open)}
          aria-expanded={showTerms}
          aria-controls="challenge-terms"
          className="flex items-center gap-1.5 rounded text-xs font-semibold text-slate transition-colors duration-200 hover:text-ink"
        >
          <ChevronRightIcon
            className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${
              showTerms ? "rotate-90" : ""
            }`}
          />
          {modal.termsLabel}
        </button>

        {/* The small print, labelled. Four flat gray sentences meant finding the
            one you cared about took reading all four; the label on the left is
            the whole fix, and it costs nothing in height because the text sets
            beside it rather than under it.

            A definition list, because that is what this is. The label column is
            fixed so the three answers start on the same line as each other — a
            column that sized to its own words would stagger them.

            Side by side only where there's width for it. A 6.5rem label column
            out of a 375px screen leaves the answer a gutter to wrap in, so on a
            phone the label sits above its line instead, which is both shorter
            and easier to read. */}
        {showTerms ? (
          <dl id="challenge-terms" className="mt-3 space-y-1.5 sm:space-y-2">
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
        ) : null}
      </div>
    </div>
  );
}
