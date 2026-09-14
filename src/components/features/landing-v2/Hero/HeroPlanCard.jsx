import Image from "next/image";
import BlotMark from "../BlotMark";

import HeroCardActions from "./HeroCardActions";

// A campaign plan, sized to the same square as an ad in the marquee.
//
// It exists because a strip of six generated images says Blot makes pictures,
// which is the smallest true thing about the product and the one every other AI
// ad tool also claims. The plan and analysis cards between them are what say it
// decides the campaign and then reads the result — the parts an agency charges
// for. See CLAUDE.md: the bar is better strategic decisions, not better images.
//
// Labels are deliberately the plainest words available. "Objective" is the word
// Meta uses and the word the codebase uses, and it is also a word a reader
// skims past; "Goal" is the same fact at a third the reading age. Same for
// "Audience" to "Who".
const MAX_ROWS = 2;

export default function HeroPlanCard({ intro, rows }) {
  return (
    // The actions are pinned to the bottom with mt-auto, so the card reads
    // top-to-bottom as proposal then decision.
    //
    // Centred on phones, top-aligned from md: the action row is phone-hidden,
    // so on a phone there's no pinned footer for the slack to collect above,
    // and centring keeps the three lines from sitting in the top third of an
    // otherwise empty card.
    <div className="flex h-full flex-col justify-center gap-1.5 px-3.5 py-3 md:justify-start">
      {/* Blot speaking, not a card label, so the strip proves a machine decided
          this rather than reading as a screenshot of some dashboard widget.
          Ink and medium, not slate and uppercase, so it outranks the labels
          beneath it instead of sitting above them as chrome.

          First person singular, the way Blot writes in the product ("I built
          the 3 ads and they're loaded in the editor" is real copy). "for you"
          is what makes the speaker legibly not the reader. */}
      {/* ⚠️ items-start, not items-center: these intros can wrap to two lines,
          and centring floats the mark beside the gap between the lines instead
          of the sentence's first word.

          mt-[0.15rem] is optical, not geometric: aligning the mark's box to the
          text's box puts a round glyph slightly high against a cap height. */}
      <p className="flex items-start gap-1.5 text-[13px] font-medium leading-snug text-ink">
        {/* The mark, not a wordmark and not an avatar circle. It is the same
            inline-logo pattern the campaign report uses for "Blot says" lines,
            at the same 12px, so a reader who has seen one has seen both.

            Both the ink and the white mark ship and CSS picks; see BlotMark. */}
        <BlotMark className="mt-[0.15rem] h-3.5 w-3.5 shrink-0" />
        {intro}
      </p>

      {/* A definition list, because that is exactly what it is: three labelled
          facts. The dotted rule carries the eye across the gap without drawing a
          full table, which at 240px would be more chrome than content. */}
      {/* A tight group under the intro, with the empty space below it
          deliberate: these rows are one thing, a plan, so they stay a block
          under the sentence that introduces them, and the slack collects in
          one place above the pinned actions.

          ⚠️ MAX_ROWS is capped at 2 because the cell's height is a share of the
          viewport (17svh, 96-160px) while this card's content has a fixed
          floor, so the two do not scale together and the cell's
          `overflow-hidden` silently guillotines whatever does not fit. Two
          rows is the number that fits the smallest cell at every width; a
          responsive cap (more rows from md) would make the card's height
          depend on a breakpoint while the cell's depends on viewport height,
          crossing over again on a short desktop window. */}
      <dl className="flex flex-col gap-1.5">
        {rows.slice(0, MAX_ROWS).map((row) => (
          <div key={row.label} className="flex items-baseline gap-2">
            <dt className="shrink-0 text-[11px] text-slate">{row.label}</dt>
            <span className="min-w-0 flex-1 border-b border-dotted border-ink/20" />
            <dd className="shrink-0 text-right text-[11.5px] font-medium text-ink">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <HeroCardActions />
    </div>
  );
}
