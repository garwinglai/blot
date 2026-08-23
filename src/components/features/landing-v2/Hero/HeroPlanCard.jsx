import Image from "next/image";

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
export default function HeroPlanCard({ intro, rows }) {
  return (
    // Not justify-center any more: the actions are pinned to the bottom with
    // mt-auto, so the card reads top-to-bottom as proposal then decision. py-4
    // and gap-2.5 rather than anything looser because this has to survive the
    // 205px card a 320px phone gets, where a taller rhythm clips.
    <div className="flex h-full flex-col gap-2 px-5 py-4">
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
      <dl className="flex flex-col gap-2.5">
        {rows.map((row) => (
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
