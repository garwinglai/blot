"use client";

import { TUTORIAL_STEP_IDS, filledStepCount } from "@/lib/tutorial/tutorialSteps";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * One dot per step, filling as the owner goes. Colour alone carries the state,
 * since an outline at seven pixels is a smudge.
 *
 * ⚠️ Derived from `stepId`, never counted separately. See filledStepCount for the
 * edge cases.
 *
 * ⚠️ The row length is the step list, not a constant. TUTORIAL_STEP_IDS depends on
 * the landing-page switch (see landingPageEnabled.js).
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
      // The pill is a live region, so screen readers announce this label as each
      // step lands. The dots themselves are hidden from them.
      role="img"
      aria-label={`Step ${Math.min(current + 1, total)} of ${total}`}
    >
      {TUTORIAL_STEP_IDS.map((id, i) => (
        <span
          key={id}
          aria-hidden="true"
          // Only the colour transitions, so a filling dot reads as the step landing.
          className={`h-[7px] w-[7px] shrink-0 rounded-full transition-colors duration-300 ${
            i < current ? "bg-plum" : i === current ? "bg-plum" : "bg-slate/25"
          }`}
        />
      ))}
    </span>
  );
}
