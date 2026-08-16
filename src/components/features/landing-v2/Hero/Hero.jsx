"use client";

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
    approval,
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
          wins and the anchor stops doing anything — so every line added here is
          paid for in ad strip. Splitting the subhead into two paragraphs cost 65px
          and pushed a 390x844 iPhone from 71% to 84%; the mb-4/mb-6/mt-5 mobile
          gaps below (each with an md: original beside it) buy 36px of that back
          and put it at 75%, which is the number this whole rule was tuned to.
          Measured, not guessed: 390 and 412 sit on or inside the anchor, a 375
          iPhone SE runs 101px over it and starts its strip at 83%. If the fold
          copy grows again, re-measure the SE first — it is the one that breaks. */}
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
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-4 py-2 shadow-sm backdrop-blur-md md:mb-6">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink md:text-[13px]">
            {metaEyebrow.pre}
          </span>
          <MetaGlyph className="h-4 w-4 shrink-0 text-[#0081FB]" />
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink md:text-[13px]">
            {metaEyebrow.post}
          </span>
        </div>

        {/* 2.375rem on mobile, up from 2rem. The hook is the one thing the fold
            has to land, and at 32px it read as body copy sized up rather than as
            a headline.

            One string, rendered whole. This used to be `{pre}<span
            class="text-plum">{accent}</span>{post}` so a phrase could carry the
            brand colour; the headline no longer accents anything, and keeping
            the split would have meant shipping an empty span on every render. */}
        <h1 className="mb-4 text-balance text-[2.375rem] font-semibold leading-[1.05] tracking-[-0.03em] text-ink md:mb-6 md:text-[2.75rem]">
          {headline}
        </h1>

        {/* Two paragraphs, not one block of three sentences. The approval line
            is the objection-killer and it was reading at paragraph speed as the
            tail of the sentence before it. Its own row, one weight up and in
            full ink, makes it the last thing read before the button. */}
        <p className="mb-3 max-w-xl text-[17px] leading-relaxed text-slate md:text-[18px]">
          {subhead}
        </p>

        <p className="mb-6 max-w-xl text-[17px] font-medium leading-relaxed text-ink md:mb-9 md:text-[18px]">
          {approval}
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
        <ul className="mt-5 mx-auto grid w-fit grid-cols-2 gap-x-5 gap-y-3 sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-y-2 md:mt-7 lg:justify-start">
          {proofPoints.map((point) => (
            <li key={point} className="flex items-center gap-1.5 text-sm text-slate">
              <CheckIcon className="h-4 w-4 shrink-0 text-plum" />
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
