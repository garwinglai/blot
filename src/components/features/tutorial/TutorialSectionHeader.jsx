"use client";

import { TUTORIAL_SCRIPT } from "@/lib/tutorial/tutorialScript";
import { TUTORIAL_GUTTER } from "./TutorialSpeaker";

/**
 * "Next up: Creatives" — the chapter heading under a section's closing divider.
 *
 * ⚠️ IT IS KEYED ON THE STEP ABOVE IT, NOT THE ONE BELOW. The seam only exists
 * where a debrief just ended, and two blocks open by finishing the previous
 * step's business rather than starting their own. See the `nextUp` note in
 * tutorialScript for why announcing those would name a section and then not
 * start it. No label means no heading, which is the common case.
 *
 * ⚠️ AN EYEBROW OVER A TITLE, NOT ONE SMALL LINE. It started as the 11px house
 * label used for the suggested tasks and was too quiet to do its job: at the
 * same weight as a caption it read as a footnote on the section above rather
 * than as the start of the next one. Splitting the two halves is what buys the
 * size — "Next up" stays a caption, and the destination becomes the largest
 * word in the transcript, which is the one thing the owner is about to go
 * looking for in the menu.
 *
 * ⚠️ THE TITLE IS THE ONLY TEXT ABOVE 15px HERE, AND ONLY FOUR OF THESE EXIST.
 * That is what keeps it a hierarchy rather than shouting. Do not reach for it
 * elsewhere in the transcript.
 *
 * ⚠️ NEUTRAL, NOT PLUM. A plum heading tested well and says the wrong thing:
 * plum is this product's interactive colour (links, primary buttons), so a
 * plum-coloured line that does nothing when clicked is a promise the transcript
 * cannot keep.
 */
export default function TutorialSectionHeader({ afterStepId }) {
  const label = TUTORIAL_SCRIPT[afterStepId]?.nextUp;
  if (!label) return null;
  return (
    // ⚠️ NO BOTTOM MARGIN, DELIBERATELY. The rule sits 16px above and the block
    // below opens with its own 8px of padding, so the heading is twice as close
    // to the section it introduces as to the one it ends. Adding a gap here
    // centres it between the two and it stops belonging to either.
    //
    // One <h3> rather than two <p>s so a screen reader announces it as the
    // heading it looks like, and reads it as "Next up, Creatives".
    // ⚠️ INDENTED TO THE SAME COLUMN AS BLOT'S WORDS, THOUGH IT IS NOT BLOT
    // SPEAKING AND GETS NO MARK. Every block below it now sits 26px in behind an
    // avatar, so a heading flush to the left edge would be the one line in the
    // transcript hanging off the side of the text column. The rule above it still
    // spans the full width, which is correct: a rule divides the column, a
    // sentence belongs in it. See TUTORIAL_GUTTER.
    <h3 className={TUTORIAL_GUTTER}>
      <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate">
        Next up
      </span>
      <span className="block text-[17px] font-semibold leading-tight text-ink">{label}</span>
    </h3>
  );
}
