import Image from "next/image";
import ColumnLabel from "./ColumnLabel";
import ColumnPayoff from "./ColumnPayoff";

// The "with Blot" half: one ask, and everything it produced, waiting on a yes.
//
// Reads top to bottom as a conversation: the ask, then everything it produced,
// then the one decision left. The prompt leads because a reader who sees the
// sentence first understands every pixel under it, where a reader who meets the
// output first has to work backwards to find out what caused it.
//
// Push to Meta is plum, which is the page's colour for APPROVAL — the same plum
// as Approve brief, Approve ads, and the analyst's Scale and Refresh. One colour
// for one meaning, so a reader who has scrolled the whole page knows what a plum
// button does before reading its label. This one happens to be the moment money
// starts moving, which is why it says where the work is going rather than how
// the reader feels about it.
//
// The whole surface is deliberately ONE card. The left column is six separate
// rows that never resolve; this is a single object with a single decision at the
// end of it, and that contrast is the argument the section is making.
function MentionChip({ label }) {
  return <span className="rounded bg-slate/25 px-1.5 py-0.5">{label}</span>;
}

export default function AfterColumn({
  label,
  prompt,
  draftLabel,
  draft,
  ads,
  deny,
  approve,
  total,
  note,
  verdict,
}) {
  return (
    // flex-col so the payoff can lead on a phone. The label carries no order
    // class, keeping the default 0, so it stays first at every width.
    <div className="flex flex-col">
      <ColumnLabel tone="brand">{label}</ColumnLabel>

      <ColumnPayoff
        total={total}
        note={note}
        verdict={verdict}
        className="order-2 lg:order-5"
      />

      {/* ⚠️ self-end + w-full, NOT ml-auto. The column became a flex-col so the
          payoff could lead on a phone, and an auto cross-axis margin on a flex
          child stops it stretching and sizes it to its CONTENT instead. The card
          silently collapsed from 344px to 272px and took the ad thumbnails down
          from 165px to 131px with it — right-aligned, so it still looked
          deliberate. w-full restores the stretch, max-w caps it, self-end does
          the right-alignment ml-auto used to do.
          
          The ask comes FIRST: the section reads the way the product does — you
          say one sentence, and everything under it is the answer.
          
          The ask sits on the LEFT edge and the card it produced on the RIGHT.
          They are deliberately on opposite edges: the sentence is the input and
          the card is the output, and staggering them makes the column read as a
          exchange rather than as one stacked block. Both are capped to 344px so
          neither can grow into the other's edge. */}
      <div className="order-3 mt-8 flex justify-start lg:order-3 lg:mt-3">
        <div className="max-w-[344px] rounded-2xl rounded-bl-sm bg-coal px-4 py-2.5 text-[14px] leading-relaxed text-cream shadow-sm shadow-ink/10">
          {prompt.map((seg, i) =>
            seg.mention ? (
              <MentionChip key={i} label={seg.mention} />
            ) : (
              <span key={i}>{seg.text}</span>
            )
          )}
        </div>
      </div>

      <div className="order-4 mt-2 w-full max-w-[344px] self-end rounded-2xl border border-ink/10 bg-white p-2.5 shadow-sm shadow-ink/5">
        {/* Row 1: the plan. Three facts across, because at this width three
            columns fit and a stacked list would out-tall the ads below it and
            unbalance the card. */}
        <div className="rounded-xl border border-ink/10 bg-paper px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate">
            {draftLabel}
          </p>
          <dl className="mt-2 grid grid-cols-3 gap-3">
            {draft.map((row) => (
              <div key={row.label}>
                <dt className="text-[11px] text-slate">{row.label}</dt>
                <dd className="mt-0.5 text-[13px] font-medium text-ink">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Row 2: what it made. Two angles on one product, side by side.

            aspect-[4/5], which is these files' native shape and Meta's feed
            ratio. Framed square they were cropped 20% and the crop came off the
            BOTTOM, which is exactly where an ad keeps its call to action — the
            strongest thing in the creative was the one part cut off.

            ⚠️ THE CARD'S max-w-[344px] IS WHAT MAKES THIS SECTION FIT A LAPTOP.
            Left to fill the column these two ran 223px wide and 279px TALL — 43%
            of the card, and the single reason the section overflowed a 1440x780
            viewport by 181px. The card is now sized to exactly these two
            thumbnails plus its own padding, so widening the card silently
            re-inflates the ads and breaks the fit. Do NOT crop to reclaim
            height either: scale the box, never the ratio. */}
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {ads.map((ad) => (
            <div
              key={ad.src}
              className="relative aspect-[4/5] overflow-hidden rounded-xl border border-ink/10 bg-paper"
            >
              <Image
                src={ad.src}
                alt={ad.alt}
                fill
                sizes="(min-width: 1024px) 240px, 45vw"
                className="object-cover"
              />
            </div>
          ))}
        </div>

        {/* The decision. "Push to Meta" rather than "Approve" because this is
            the moment money starts being spent, and the button should say where
            the work is going, not how the reader feels about it. */}
        <div className="mt-2.5 flex justify-end gap-2">
          <span className="rounded-full border border-ink/20 px-3.5 py-1.5 text-[13px] font-medium text-slate">
            {deny}
          </span>
          <span className="rounded-full bg-plum px-3.5 py-1.5 text-[13px] font-medium text-on-plum">
            {approve}
          </span>
        </div>
      </div>

    </div>
  );
}
