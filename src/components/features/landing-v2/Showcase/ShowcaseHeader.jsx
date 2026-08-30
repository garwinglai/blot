"use client";

import { SHOWCASE_HEADER } from "@/content/showcase";

/**
 * The section title, and nothing else.
 *
 * ⚠️ IT USED TO CARRY THE TWO MODES AS CHIPS and that was the section's design
 * problem. The chips sat 60px above the tab rail at the same size, the same
 * rounded shape and the same centred alignment — a legend and a control drawn
 * as the same object. Nothing in the form said which one was pressable, so the
 * band read as six tabs rather than as a statement over three.
 *
 * The modes moved onto the frame's two halves, where the left column IS you
 * working and the right column IS Blot working. Same idea, shown at the moment
 * it applies instead of announced two bands earlier, and the section is left
 * with exactly one row of pills: the one you can press.
 *
 * ⚠️ DO NOT PUT A SECOND CONTROL-SHAPED ROW BACK IN HERE. If the modes need to
 * be stated at the top again, they have to be plain text at a different weight
 * from the tabs — the moment they are pills again this is back where it started.
 *
 * ⚠️ THE SUBHEAD IS GONE TOO, and it is the third thing tried in this slot. It
 * briefly read "Whether you want Blot to do all the work, or just ask for
 * guidance" — the constraint above, honoured: centred prose, regular weight, no
 * border, nothing pressable. It worked and it was still removed, because a title
 * that ASKS a question ("What can Blot do?") does not want an answer in the line
 * underneath. The tabs and the frame are the answer, and a sentence in between
 * spends the reader's attention before they reach it.
 *
 * So: a question, then the three roles that answer it. If prose comes back here,
 * the plain-text rule above still stands.
 */
export default function ShowcaseHeader() {
  return (
    <h2 className="mb-6 text-center text-[26px] font-bold leading-tight tracking-tight text-ink md:mb-8 md:text-4xl">
      {/* `title` is a list of authored lines: each is its own block on a phone
          and they flow back into one line from md. Today's copy is a single
          17-character entry that never needs the break, so this loop is doing
          nothing visible — it stays because every title this section has had
          before it was two lines on a phone, and the next one probably is too. */}
      {SHOWCASE_HEADER.title.map((line, i) => (
        <span key={line} className="block md:inline">
          {line}
          {i < SHOWCASE_HEADER.title.length - 1 ? " " : ""}
        </span>
      ))}
    </h2>
  );
}
