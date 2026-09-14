"use client";

/**
 * ⚠️ The `ui` mark, not the `landing-v2` one. The landing mark is for force-dark
 * surfaces (/start, /signup). This one ships both logos and lets the pre-paint
 * theme class pick, which the tutorial needs because it follows the owner's
 * theme. The `ui` barrel does not export it.
 */
import BlotMark from "@/components/ui/BlotMark";

/**
 * Blot's mark, and everything it is saying, in one column.
 *
 * One mark per step, not per paragraph. The mark shows where a step starts and
 * the shared indent shows how far it runs, so the debrief gets no second mark.
 * The step's card sits inside the column too.
 *
 * The mark aligns to the first line of type, not the block. `mt-[3px]` sits an
 * 18px mark on the cap height of a 15px line.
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
