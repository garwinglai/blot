"use client";

import { Fragment } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { HERO_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import AiGeneratedPill from "../AiGeneratedPill";
import HeroAdMarquee from "./HeroAdMarquee";
import HeroChatDemo from "./HeroChatDemo";
import MetaGlyph from "./MetaGlyph";
import { StartCta } from "../StartCta";

const fmt = (n) => n.toLocaleString("en-US");

export default function HeroV2({ onOpenSignup }) {
  const {
    metaEyebrow,
    headline,
    subhead,
    ctaPrimary,
    proofTitle,
    proofPoints,
    marquee,
  } = HERO_V2;

  return (
    // The gap is no longer the knob. It used to be the only thing deciding how
    // much of the ad strip cleared the fold, and a fixed gap cannot do that job:
    // the phones with the most vertical room are also the wide ones where the
    // headline drops from three lines to two, so they gained height AND spent
    // one line less, and the fold slid ~100px down onto the moves row and the
    // chat card. A Pixel 8 opened on the chat demo. The knob is now the left
    // column's min-height, below; this is just the space between two blocks.
    <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-14">
      {/* Left: the pitch and the one thing to do about it. min-w-0 on both
          columns: the marquee track is wider than the viewport, and without it
          the grid track sizes to that and the whole page scrolls sideways.

          The min-height is what puts the ad strip in the same place on every
          phone. It sets where this column ENDS rather than how tall its words
          are, so a two-line headline and a three-line headline hand the strip
          the same starting line. 82svh is that line: everything between here and
          the strip measures 11rem (the 6rem top pad, the 3rem grid gap, the AI
          pill and its own gap), so the ads break the fold at 75% and the moves
          row and the chat card fall under it on every phone from a 390x844
          iPhone to a 412x915 Pixel.

          75%, not the 82% this started at. 82 was set when the ad card was a
          flat 192px: a short strip has to start late to still reach past the
          fold, and every pixel it waited was paid in empty paper above it. The
          card is sized against the viewport now, so the strip is tall enough to
          break the fold from much higher up, and the fold spends the difference
          on ads instead of air.

          svh, not vh: vh is the tall viewport with the address bar HIDDEN, and
          sizing the first screen to a height the reader cannot see yet is how
          the peek becomes nothing at all on a real phone.

          justify-center, so a tall phone's slack is split above and below the
          words instead of pooling under them. Stacked from the top it left a
          160px hole between the last proof point and the ads on a Pixel 8, which
          reads as a missing element rather than as air. Centred, the pitch sits
          in the middle of its own screen with the same gap on each side of it,
          which is the one arrangement that never looks like a mistake.

          Phones only. A tablet has the same short pitch and 300px more screen,
          so the same rule there is not a fold, it is a hole — 315px of nothing
          above the eyebrow on an iPad. Above md the hero goes back to flowing at
          its own height.

          ⚠️ All of the above only holds while the words FIT inside that
          min-height. Once the column is taller than the anchor, content height
          wins, the anchor stops doing anything, and every extra line is paid for
          in ad strip. Every phone currently sits inside it, measured rather than
          assumed: 360/375/390/412/430 come in at 74/79/27/74/82px of headroom,
          re-measured after the headline grew to three rows and the subhead
          shrank to one. Those two moves nearly cancel: the headline alone put
          390 at -28px and the ad strip slipped to 78%, and the one-line subhead
          bought 55px back. Earlier copy read 48/54/3/52/62, and 20/26/3/52/89
          before that.

          390 is the binding case, and it is binding by 3px — re-measure it
          before adding a word or a pixel anywhere above. It is the width where
          the headline has already gone fluid but the subhead still needs three
          rows, so it carries the most type in the least room.

          That headroom is also why the gaps are two-tier. Slack does not become
          air BETWEEN the blocks, it pools above and below them, because this
          column is centred — so a wide phone was showing 172px of empty paper
          wrapped around a tight clump of text. The base gaps spend that headroom
          on rhythm, and `max-[380px]:` runs a tighter set on the narrow phones
          that cannot afford them.

          The scale is 24 / 20 / 40 / 32 (eyebrow, headline, subhead, checklist)
          and it is ordered, not uniform. The eyebrow labels the headline and the
          headline runs straight into the subhead, so those two gaps are the
          small ones; the 40 under the subhead is the column's one real break,
          where the claim stops and the thing to do about it starts. It was
          32/32/48/36, which gave the two halves of one sentence more air than
          the break between the two halves of the page.

          ⚠️ The narrow tier is 20 / 16 / 32 / 24, which is much closer to the
          base than it used to be. It ran 16/16/24/20 — near-uniform, so 360 and
          375 lost the rhythm entirely — and that was set when those widths had
          about 20px of headroom. They have 37 and 42 now, because the subhead
          collapsed to one row, so the tier can afford to be a scale instead of a
          squeeze. Re-measure it whenever the subhead's row count changes.

          ⚠️ 3px at 390 is the entire budget. An avatar-and-count pill under the
          CTA was built and then pulled, and it cost ~53px on its own — enough to
          take every phone negative and force both gap tiers down to pay for it.
          Anything of that size arriving here needs something else to leave. */}
      <div className="flex min-h-[calc(75svh-11rem)] min-w-0 flex-col items-center justify-center text-center md:min-h-0 lg:items-start lg:text-left">
        {/* This line carries the two facts the headline no longer says: which
            platform, and that a person stays in the loop. It was styled as fine
            print — 11px, ink/80 on a half-transparent white, letters held
            0.2em apart — which is how a legal disclaimer looks, not how a
            positioning statement looks, and at that weight readers skip it and
            arrive at the hero not knowing this is Meta.

            The bump is size, contrast and TIGHTER tracking. Wide tracking makes
            small caps look considered, but it also makes the eye read letters
            rather than words; pulling 0.2em back to 0.14em while going up a step
            makes it scan as two words. Full ink on near-solid white does the
            rest. The glyph goes up with the type so the Meta mark is the thing
            that catches first, and keeps its brand blue as the one spot of
            colour, which is what makes the platform legible at a glance.

            It still must not compete with the h1 below it: this stays uppercase
            at 13px against a 44px headline, so it reads as a label on the page,
            not a second headline. */}
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-4 py-2 shadow-sm backdrop-blur-md max-[380px]:mb-5 md:mb-6">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink md:text-[13px]">
            {metaEyebrow.pre}
          </span>
          <MetaGlyph className="h-4 w-4 shrink-0 text-[#0081FB]" />
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink md:text-[13px]">
            {metaEyebrow.post}
          </span>
        </div>

        {/* One string, rendered whole. This used to be `{pre}<span
            class="text-plum">{accent}</span>{post}` so a phrase could carry the
            brand colour; the headline no longer accents anything, and keeping
            the split would have meant shipping an empty span on every render.

            The size is fluid on phones because the LINE COUNT is the
            requirement, not the size. A headline that breaks to three rows reads
            as three fragments, and at a fixed 2.375rem this one did exactly that
            on every phone narrower than a Pro Max. The size a phone can carry in
            two rows is a function of how wide it is, so it is written as one.

            0.087 is measured, not chosen, and it now survives BOTH constraints
            at once rather than being decided by either.

            WRAP: the headline is 71 characters and takes three rows on every
            phone. Sweeping the compiled page a thousandth at a time, three rows
            hold from 0.087 up to 0.092 and break to four somewhere before
            0.095, at every width from 360 to 440. Going the other way does not
            help — the 1.5rem floor stops the type at 24px and it is STILL three
            rows there, so there is no size at which this string is two.

            FOLD: 0.087 leaves +27px at the binding 390x844 case, and every
            4-row coefficient blows it (0.095 is -15px, 0.100 is -23px). So the
            two limits agree for once, and the safe band is 0.087-0.092.

            It stays at the BOTTOM of that band deliberately. The top would buy
            1.7px of type at 390 and spend the entire margin doing it — one
            added word would then take a fourth row silently. The low end is
            what the original sweep chose for the same reason: let the narrowest
            phone be the one that fits rather than the one that breaks.

            Clamped at both ends. The floor holds down to a ~324px viewport, below
            which two rows stop being possible at a readable size; nothing that
            narrow is still in use. The ceiling matters more, because without it
            the formula keeps growing through the 430-767px gap below md and lands
            at 70px on a small tablet.

            ⚠️ 0.087 is tuned to THIS string, which is now three rows rather than
            two. It has held through four headlines — 0.098 originally, 0.087
            for "Save 10+ hours a week…", unchanged through "Meta ads that build
            and run themselves." on the fold argument, and unchanged again here
            because 3 rows at 0.087 is the only arrangement that clears 390.
            Change the words and re-run both sweeps; the margin is one row, and
            a fourth row costs the ad strip about 25px of its fold break. */}
        <h1 className="mb-5 text-balance text-[clamp(1.5rem,(100vw-3rem)*0.087,2.375rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink max-[380px]:mb-4 md:mb-6 md:text-[2.75rem] lg:text-[2.5rem] xl:text-[2.75rem]">
          {headline.map((seg, i) =>
            seg.accent ? (
              <span key={i} className="text-plum">
                {seg.text}
              </span>
            ) : (
              <span key={i}>{seg.text}</span>
            )
          )}
        </h1>

        {/* One paragraph, hard-broken between the entries rather than two <p>s.
            The second sentence continues the first, so it wants a new row and
            not the gap a paragraph would open above it. A <br /> is the right
            tool precisely because it carries no semantics: the block stays one
            paragraph to a screen reader and to selection. */}
        {/* ⚠️ 19px, up from 17px, because the copy shrank to four words. A short
            line at body size reads as a caption under the headline rather than
            as the second half of it, and this one is the reader's half of the
            conversation the headline starts — it has to be heard.

            19 and not 22: the h1 is 27.1px at a 360px viewport, so 22 would put
            the two within 1.2x of each other and the fold would have two
            headlines. At 19 the ratio is 1.43 and the rest of the hierarchy is
            carried by weight and colour (semibold ink against regular slate)
            rather than by size alone.

            mb-10 rather than mb-12. This is the one real break in the column —
            everything above it is the claim, everything below is what to do
            about it — but 48px was set when the subhead was three rows and
            needed the distance to separate from the button. At one row it just
            read as a hole. */}
        <p className="mb-10 max-w-xl text-[19px] leading-relaxed text-slate max-[380px]:mb-8 md:mb-9 md:text-[20px]">
          {subhead.map((line, i) => (
            <Fragment key={line}>
              {i > 0 && <br />}
              {line}
            </Fragment>
          ))}
        </p>

        <StartCta label={ctaPrimary} onClick={onOpenSignup} />


        {/* Two-up on mobile: four stacked lines cost four rows of the fold and
            pushed the ad strip off it entirely. A 2x2 block spends two.
            Deliberately a grid, not a wrapping row — wrapped, four of these
            break 2/1/1 and the ragged edge reads as a mistake. w-fit keeps the
            columns tight to their content and centres the block as a unit.

            Kept at text-sm while the headline and subhead grew: these are the
            two longest strings sharing a ~160px column, and a size up is what
            starts them wrapping. */}
        {/* A heading and a single stacked column, where this was a bare 2x2.
            Three entries cannot be two columns: 2+1 leaves a hole in the corner,
            and this file has twice been rewritten to get rid of exactly that
            ragged edge. One column also gives every line the full text width
            instead of half of it, so all three fit on one row each at 360 with
            room to spare — the old block had an entry wrapping on every phone
            but the widest.

            w-fit + mx-auto so the block centres as a UNIT while its contents
            stay left aligned. Centring the lines themselves would put each tick
            at a different x and the list would lose the edge that makes it read
            as a list.

            ⚠️ mt-6, down from mt-9. Four rows of type where there were two costs
            the fold about 56px, and 390x844 only had 27px of headroom to give.
            The gap above is what paid for most of it — see the fold note on the
            column's min-height above, and re-measure before growing this. */}
        <div className="mx-auto mt-8 w-fit text-left max-[380px]:mt-6 lg:mx-0">
          {/* lg:mx-0 is what puts this back under the headline on desktop. The
              block is w-fit, so mx-auto centred it inside a left-aligned column
              and it sat indented from everything above it — the eyebrow, the
              headline and the button all start at the column's left edge and
              this one floated in the middle. On phones mx-auto is still right:
              there the whole column is centred and the block goes with it.

              ⚠️ The heading centres on phones and the LIST does not. That is
              deliberate. Everything above here is a centred stack, so a heading
              flush to a ragged left edge reads as a fragment of a different
              layout; but centring the items themselves would put every tick at a
              different x and the list would stop being scannable. Centred
              heading over a left-aligned block is the one arrangement that
              belongs to both. */}
          <p className="mb-2.5 text-center text-sm font-medium text-ink lg:text-left">
            {proofTitle}
          </p>

          <ul className="grid gap-y-2">
            {proofPoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-1.5 text-sm text-slate"
              >
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
                {point.replace("{signup}", fmt(SIGNUP_GRANT))}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Right: what Blot made, and the chat it came out of. */}
      <div className="flex w-full min-w-0 flex-col gap-4">
        {/* Labels the strip below it. Held right and dimmed: above the fold it
            is a disclosure, not a headline, and it should not compete with the
            ads it labels. */}
        <AiGeneratedPill className="-mb-1 self-end opacity-60" />
        <HeroAdMarquee ads={marquee} />
        <HeroChatDemo onOpenSignup={onOpenSignup} />
      </div>
    </div>
  );
}
