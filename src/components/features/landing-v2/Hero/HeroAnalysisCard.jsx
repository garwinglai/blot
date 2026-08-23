import Image from "next/image";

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
export default function HeroAnalysisCard({ intro, bars, rows, note }) {
  return (
    // mt-auto on the actions pins them to the bottom, so the card reads
    // evidence, then verdict, then decision. py-4 and gap-2.5 keep all four
    // blocks inside the 205px card a 320px phone gets.
    <div className="flex h-full flex-col gap-2 px-5 py-3.5">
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
      <p className="flex items-center gap-1.5 text-[13px] font-medium leading-snug text-ink">
        {/* The mark, not a wordmark and not an avatar circle. It is the same
            inline-logo pattern the campaign report uses for "Blot says" lines,
            at the same 12px, so a reader who has seen one has seen both.

            unoptimized because it is a 2KB SVG: routing it through the image
            optimizer costs a request and a cache entry to save nothing. */}
        <Image
          src="/logo/primary.svg"
          alt="Blot"
          width={14}
          height={14}
          unoptimized
          className="h-3.5 w-3.5 shrink-0"
        />
        {intro}
      </p>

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
      <ul className="flex flex-col gap-3">
        {bars.map((bar) => (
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

      {/* The money, under the shape. The bars say how the funnel is behaving and
          these two say what it cost, which is the pair an owner actually judges
          a week on — a campaign can look healthy all the way down the funnel and
          still be losing money per sale. Same dotted row as the plan card, so
          the two cards read as one system rather than two designs. */}
      <dl className="flex flex-col gap-2">
        {(rows || []).map((row) => (
          <div key={row.label} className="flex items-baseline gap-2">
            <dt className="shrink-0 text-[11px] text-slate">{row.label}</dt>
            <span className="min-w-0 flex-1 border-b border-dotted border-ink/20" />
            <dd className="shrink-0 text-right text-[11.5px] font-medium text-ink">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* The one line that is worth the card. Ink, not slate: it outranks
          everything above it. */}
      <p className="text-[11px] leading-snug text-ink">{note}</p>

      <HeroCardActions />
    </div>
  );
}
