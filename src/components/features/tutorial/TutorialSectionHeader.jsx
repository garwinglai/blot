"use client";

import { TUTORIAL_SCRIPT } from "@/lib/tutorial/tutorialScript";
import { TUTORIAL_GUTTER } from "./TutorialSpeaker";

/**
 * "Next up: Products", the chapter heading under a section's closing divider.
 *
 * ⚠️ Keyed on the step above it, not the one below. See the `nextUp` note in
 * tutorialScript. No label means no heading, which is the common case.
 *
 * An eyebrow over a title. The destination is the largest text in the
 * transcript, so keep that size for these headings only.
 *
 * Neutral, not plum. Plum is the interactive colour, and this does nothing when
 * clicked.
 */
export default function TutorialSectionHeader({ afterStepId }) {
  const label = TUTORIAL_SCRIPT[afterStepId]?.nextUp;
  if (!label) return null;
  return (
    // No bottom margin, so the heading sits closer to the section it introduces
    // than to the one it ends.
    //
    // One <h3> so a screen reader announces it as a heading.
    // Indented to TUTORIAL_GUTTER to line up with Blot's words, with no mark,
    // because it is not Blot speaking.
    <h3 className={TUTORIAL_GUTTER}>
      <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate">
        Next up
      </span>
      <span className="block text-[17px] font-semibold leading-tight text-ink">{label}</span>
    </h3>
  );
}
