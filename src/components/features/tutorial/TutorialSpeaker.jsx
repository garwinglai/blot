"use client";

/**
 * ⚠️ THE `ui` MARK, NOT THE `landing-v2` ONE, AND THEY ARE NOT INTERCHANGEABLE.
 * The landing copy is imported by force-dark surfaces (/start, /signup); this one
 * ships both logos and lets the pre-paint theme class pick, which is what the
 * tutorial needs because it runs inside the platform and follows the owner's
 * theme. Not from the `ui` barrel, which exports BlotLockMark but not this.
 */
import BlotMark from "@/components/ui/BlotMark";

/**
 * Blot's mark, and everything it is saying, in one column.
 *
 * ⚠️ ONE MARK PER STEP, NOT PER PARAGRAPH. A step is a run: opening prose, a
 * list, the instruction, the card, and the debrief once the owner comes back. The
 * mark says where that run STARTS and the shared indent says how far it goes,
 * which is the same rule /start's Transcript follows. Marking every paragraph
 * instead would be a column of logos down the side of a conversation that only
 * has one speaker, and it would stop marking anything at all.
 *
 * ⚠️ THE DEBRIEF DELIBERATELY DOES NOT GET ITS OWN. It is separated from the
 * opening by a card and by however long the owner spent in a panel, so a second
 * mark is tempting — but it belongs to the same step, and the whole job here is
 * telling the steps apart. Two marks per section makes the section boundary the
 * quieter of the two signals. The indent is what ties the debrief back.
 *
 * ⚠️ THE CARD IS INSIDE THE COLUMN TOO. It is a thing Blot handed over, not a
 * thing the page did, so it lines up with Blot's words rather than escaping to
 * the full width. It also keeps one left edge down the whole transcript.
 *
 * ⚠️ ALIGNED TO THE FIRST LINE OF TYPE, NOT TO THE BLOCK. `mt-[3px]` sits an 18px
 * mark on the cap height of a 15px line. Centred on the block it drifts further
 * down the longer the step runs, which on the Brand step is most of a screen.
 */

/**
 * The mark plus its gap, so anything rendering outside this component can line up
 * with the text rather than with the mark. Exported because the section headings
 * between steps have to share the column and are not Blot speaking.
 */
export const TUTORIAL_GUTTER = "pl-[26px]";

export default function TutorialSpeaker({ children }) {
  return (
    <div className="flex gap-2">
      <BlotMark size={18} className="mt-[3px]" />
      {/* `min-w-0` or a long unbroken string in a card stretches the column and
          pushes the mark off the left edge. */}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
