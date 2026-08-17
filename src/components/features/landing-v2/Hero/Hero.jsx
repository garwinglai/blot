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
          assumed: 360/375/390/412/430 come in at 20/26/3/52/89px of headroom.

          390 is the binding case, and it is binding by 3px — re-measure it
          before adding a word or a pixel anywhere above. It is the width where
          the headline has already gone fluid but the subhead still needs three
          rows, so it carries the most type in the least room.

          That headroom is also why the gaps are two-tier. Slack does not become
          air BETWEEN the blocks, it pools above and below them, because this
          column is centred — so a wide phone was showing 172px of empty paper
          wrapped around a tight clump of text. The base gaps (mb-8/mb-8/mb-12
          and mt-9 on the checklist) spend that headroom on rhythm, and
          `max-[380px]:` runs a tighter set on the narrow phones that cannot
          afford them.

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
        <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-4 py-2 shadow-sm backdrop-blur-md max-[380px]:mb-4 md:mb-6">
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

            0.087 is measured, not chosen: sweeping this string a pixel at a time
            against the compiled stylesheet, the largest size that still holds two
            rows is 8.8-9.0% of the text column at every width from 312px to
            382px, and the coefficient takes the low end of that band so the
            narrowest phone is the one that fits rather than the one that breaks.

            Clamped at both ends. The floor holds down to a ~324px viewport, below
            which two rows stop being possible at a readable size; nothing that
            narrow is still in use. The ceiling matters more, because without it
            the formula keeps growing through the 430-767px gap below md and lands
            at 70px on a small tablet.

            ⚠️ 0.087 is tuned to THIS string, and it moved from 0.098 when the
            headline changed. Change the words and re-run the sweep, or it
            silently goes back to three rows on a phone. */}
        <h1 className="mb-8 text-balance text-[clamp(1.5rem,(100vw-3rem)*0.087,2.375rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink max-[380px]:mb-4 md:mb-6 md:text-[2.75rem] lg:text-[2.5rem] xl:text-[2.75rem]">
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
        <p className="mb-12 max-w-xl text-[17px] leading-relaxed text-slate max-[380px]:mb-6 md:mb-9 md:text-[18px]">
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
        <ul className="mt-9 mx-auto grid w-fit grid-cols-2 gap-x-5 gap-y-3 max-[380px]:mt-5 sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-y-2 lg:justify-start">
          {/* text-left overrides the column's text-center, which the phone
              layout sets for everything above. Centred, the one point long
              enough to wrap broke into two centred lines and the second sat
              indented under the first with the tick stranded to its left; left
              aligned it reads as one item that happens to take two lines.

              items-start rather than items-center for the same reason: on a
              wrapping item a vertically centred tick floats between the two
              lines instead of marking the start of the point. mt-0.5 is the 2px
              that optically centres a 16px icon on the first 20px line. */}
          {proofPoints.map((point) => (
            <li
              key={point}
              className="flex items-start gap-1.5 text-left text-sm text-slate"
            >
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
              {point.replace("{signup}", fmt(SIGNUP_GRANT))}
            </li>
          ))}
        </ul>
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
