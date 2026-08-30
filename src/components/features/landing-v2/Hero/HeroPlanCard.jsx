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
    // Not justify-center any more: the actions are pinned to the bottom with
    // mt-auto, so the card reads top-to-bottom as proposal then decision. py-4
    // and gap-2.5 rather than anything looser because this has to survive the
    // 205px card a 320px phone gets, where a taller rhythm clips.
  // ⚠️ CENTRED ON PHONES, TOP-ALIGNED FROM md, and the split is because the
  // action row below is phone-hidden. With the buttons rendered, the content
  // wants to sit at the top and let the slack collect above a pinned footer —
  // that is what every approval card in the product looks like. With them gone
  // there is nothing at the bottom for the slack to sit above, so it became a
  // third of an empty card under three lines of text.
  //
  // Centring only where the footer is absent keeps both cases composed.
    <div className="flex h-full flex-col justify-center gap-1.5 px-3.5 py-3 md:justify-start">
      {/* ⚠️ BLOT SPEAKING, not a card label, and the difference is the whole
          reason this line exists. It used to be "CAMPAIGN PLAN" in 10px uppercase
          slate, which is how a dashboard titles a widget — so the strip read as
          screenshots of some tool, when the one thing these cards are there to
          prove is that a machine DECIDED this. A sentence in the first person
          cannot be read as a heading.

          First person singular because that is how Blot writes in the product:
          "I built the 3 ads and they're loaded in the editor" is real copy from
          the creative pipeline. "for you" is what makes the speaker legibly not
          the reader, which is the whole attribution, done without a byline or a
          logo on a card this size.

          Ink and medium, not slate and uppercase: it outranks the labels beneath
          it now instead of sitting above them as chrome. */}
      {/* ⚠️ items-START, NOT items-center, AND THE MARK GETS A NUDGE DOWN.
          These intros wrap: "I checked how your ads are doing" is two lines in a
          240px card. Centred, the 14px mark floated to the midpoint of the whole
          block — beside the gap BETWEEN the two lines rather than beside the
          sentence's first word, which reads as a bullet that has come loose.
          Top-aligned it stays with the line it belongs to however many rows the
          text takes.

          mt-[0.15rem] is optical, not geometric: aligning the mark's box to the
          text's box puts a round glyph slightly high against a cap height, so it
          comes down about 2px to sit on the same line the letters do. */}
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
      {/* ⚠️ A TIGHT GROUP UNDER THE INTRO, and the empty space below it is
          deliberate. Two other arrangements were tried against the taller 4:5
          card and both were worse. flex-1 + justify-center left the intro
          stranded at the top and the buttons stranded at the bottom with the
          same white space merely split in two. flex-1 + justify-evenly pushed
          the rows 220px apart, at which point three facts about one campaign
          stop reading as one thing.

          These three rows ARE one thing — a plan — so they stay a block, sat
          directly under the sentence that introduces them. The slack collects in
          one place, above actions that are pinned to the bottom, which is what
          every approval card in the product looks like and reads as composed
          rather than as a hole. */}
      {/* ⚠️ CAPPED, BECAUSE THE CELL SHRANK. These cards were built for a
          272x340 box and the centred fold gives them 240x190, which is not
          enough for everything the content file holds — measured, the plan card
          overflowed by 12px and the analysis card by 64px, and `overflow-hidden`
          on the cell was silently guillotining the Approve row.

          Cutting rows is the right fix rather than shrinking type, because the
          rows are the least of it: a reader glancing at a moving strip takes in
          the shape and two or three facts, never five. The full set still
          renders wherever this card gets its old size back. */}
      {/* ⚠️ TWO ROWS, AT EVERY SIZE, AND THAT IS THE WHOLE CARD NOW.

          The cell is a share of the viewport (17svh, 96-160px) but this card's
          content is not — it has a fixed floor whatever the screen is — so the
          two do not scale together and the cell's `overflow-hidden` silently
          guillotines whatever does not fit. Four rows plus the action pills is
          188px and was being cut on EVERY width, phone and desktop both.

          A responsive cap (two rows on phones, four from md) was tried and is
          worse than it sounds: it makes the card's height depend on a breakpoint
          while the cell's depends on viewport height, so the two cross over
          again on any short desktop window. One number that fits the smallest
          cell is the only version that cannot break.

          Two rows still says the whole thing this card is here to say: a machine
          picked a goal and a budget, and a person signs it off. */}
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
