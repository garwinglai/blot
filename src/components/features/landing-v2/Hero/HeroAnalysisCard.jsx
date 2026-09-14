import Image from "next/image";
import BlotMark from "../BlotMark";

import HeroCardActions from "./HeroCardActions";

// A campaign read-out, sized to the same square as an ad in the marquee.
//
// Three bars and one instruction. The bars are the evidence and the sentence is
// the decision, and the sentence is the point: a chart tells a reader how the
// campaign did, which they could get from Meta for free. What they cannot get
// from Meta is what to do next in one line.
//
// Metric names are the plain ones. "Impressions" is the industry word and
// "Views" is the same number at a third the reading age; "CTR" is worse than
// jargon, it is an abbreviation of jargon, and it means clicks. Anyone who knows
// the technical terms still reads these correctly, which is the test a plain
// word has to pass.
//
// Bars are widths, not a chart library. Three divs cannot mislead about scale
// the way a real axis can, and this is illustrative UI on a marketing page — it
// carries no live data and should not pretend to.
const MAX_BARS = 2;

export default function HeroAnalysisCard({ intro, bars, note }) {
  return (
    // mt-auto on the actions pins them to the bottom, so the card reads
    // evidence, then verdict, then decision.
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

      {/* A tight group under the intro, with the empty space below it
          deliberate: these rows are one thing, a plan, so they stay a block
          under the sentence that introduces them, and the slack collects in
          one place above the pinned actions.

          ⚠️ MAX_BARS is capped at 2 because the cell's height is a share of the
          viewport (17svh, 96-160px) while this card's content has a fixed
          floor, so the two do not scale together and the cell's
          `overflow-hidden` silently guillotines whatever does not fit. Two
          bars is the number that fits the smallest cell at every width; a
          responsive cap (more bars from md) would make the card's height
          depend on a breakpoint while the cell's depends on viewport height,
          crossing over again on a short desktop window. */}
      <ul className="flex flex-col gap-1.5">
        {bars.slice(0, MAX_BARS).map((bar) => (
          <li key={bar.label} className="flex items-center gap-2.5">
            <span className="w-12 shrink-0 text-[11px] text-slate">
              {bar.label}
            </span>
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10">
              <span
                className="block h-full rounded-full bg-plum"
                style={{ width: `${bar.pct}%` }}
              />
            </span>
          </li>
        ))}
      </ul>

      {/* The money rows ("Spent $840", "Cost a lead $27") are not rendered at
          this size. Bars say the funnel's shape and the note says what to do;
          the numbers in between are the working, which a card this small can
          afford to lose. The data stays on `rows` in HERO_V2 for a taller
          instance of this card to use. */}

      {/* The one line that is worth the card. Ink, not slate: it outranks
          everything above it. */}
      <p className="text-[11px] leading-snug text-ink">{note}</p>

      <HeroCardActions />
    </div>
  );
}
