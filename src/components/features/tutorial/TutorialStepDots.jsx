"use client";

import { TUTORIAL_STEP_IDS, filledStepCount } from "@/lib/tutorial/tutorialSteps";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * One dot per step, filling as the owner goes.
 *
 * ⚠️ IT IS A SHAPE, NOT A SCORE, AND THAT IS WHY IT IS BACK. The pill used to
 * carry an "n/8" chip and it was removed for being a second number competing
 * with the sentence beside it. A row of dots answers what that chip was trying to
 * answer — how much of this is left — without asking anyone to read or compare a
 * figure. You get the length and the position in one glance, which is the whole
 * reason a lock needs a length at all.
 *
 * ⚠️ THREE FILLS, ONE SIZE, NO RINGS. At seven pixels an outline is a smudge, so
 * the states are carried by colour alone: solid plum for done, the same plum at
 * partial strength for the step in hand, grey for what is still coming. The
 * half-strength dot reads as "in progress" with no legend, and using a lighter
 * version of the SAME colour is what makes the row scan as one bar rather than as
 * three kinds of thing.
 *
 * ⚠️ DERIVED FROM `stepId`, NEVER COUNTED SEPARATELY. `stepId` is the
 * walkthrough's own answer to "where are they", so everything before it is behind
 * them by definition. See filledStepCount for the two edge cases and why it is a
 * pure function rather than three lines inlined here.
 *
 * ⚠️ THE ROW LENGTH IS THE STEP LIST, NOT A CONSTANT. TUTORIAL_STEP_IDS is built
 * behind the landing-page switch, so hard-coding a count here would draw dots for
 * steps that are not in the walkthrough. See landingPageEnabled.js.
 */
export default function TutorialStepDots() {
  const { stepId } = useTutorial();
  const total = TUTORIAL_STEP_IDS.length;
  // The null and unknown-id cases both live in filledStepCount, where they can
  // be tested. See the notes on it.
  const current = filledStepCount(stepId);

  return (
    <span
      className="flex shrink-0 items-center gap-1"
      // ⚠️ THE COUNT IS SPOKEN, NOT DRAWN. The pill is a live region, so this is
      // what a screen reader announces as each step lands. The dots are
      // decoration to that reading and are hidden from it.
      role="img"
      aria-label={`Step ${Math.min(current + 1, total)} of ${total}`}
    >
      {TUTORIAL_STEP_IDS.map((id, i) => (
        <span
          key={id}
          aria-hidden="true"
          /**
           * ⚠️ A COLOUR TRANSITION, WHICH IS THE ONE HONEST THING TO MOVE HERE.
           * A dot that pops or scales is decoration. A dot that fills is the
           * evidence the step just landed, arriving in the same beat as the
           * transcript saying so. See the motion policy: motion is evidence.
           */
          className={`h-[7px] w-[7px] shrink-0 rounded-full transition-colors duration-300 ${
            i < current ? "bg-plum" : i === current ? "bg-plum" : "bg-slate/25"
          }`}
        />
      ))}
    </span>
  );
}
