"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { HERO_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import AiGeneratedPill from "../AiGeneratedPill";
import HeroAdMarquee from "./HeroAdMarquee";
import HeroMoveMarquee from "./HeroMoveMarquee";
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
    moves,
  } = HERO_V2;

  return (
    // gap-12 on mobile, not gap-10: the gap is the only thing between the last
    // proof point and the ad strip, so it is the knob that decides how much of
    // the strip clears the fold. Wider here pushes the ads down to a peek.
    <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-14">
      {/* Left: the pitch and the one thing to do about it. min-w-0 on both
          columns: the marquee track is wider than the viewport, and without it
          the grid track sizes to that and the whole page scrolls sideways. */}
      <div className="flex min-w-0 flex-col items-center text-center lg:items-start lg:text-left">
        <div className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/50 px-4 py-1.5 shadow-sm backdrop-blur-md">
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/80 md:text-xs">
            {metaEyebrow.pre}
          </span>
          <MetaGlyph className="h-3.5 w-3.5 text-[#0081FB]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/80 md:text-xs">
            {metaEyebrow.post}
          </span>
        </div>

        {/* 2.375rem on mobile, up from 2rem. The hook is the one thing the fold
            has to land, and at 32px it read as body copy sized up rather than as
            a headline. */}
        <h1 className="mb-6 text-[2.375rem] font-semibold leading-[1.05] tracking-[-0.03em] text-ink md:text-[2.75rem]">
          {headline.pre}
          <span className="text-plum">{headline.accent}</span>
          {headline.post}
        </h1>

        <p className="mb-9 max-w-xl text-[17px] leading-relaxed text-slate md:text-[18px]">
          {subhead}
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
        <ul className="mt-7 mx-auto grid w-fit grid-cols-2 gap-x-5 gap-y-3 sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-y-2 lg:justify-start">
          {proofPoints.map((point) => (
            <li key={point} className="flex items-center gap-1.5 text-sm text-slate">
              <CheckIcon className="h-4 w-4 shrink-0 text-plum" />
              {point.replace("{signup}", fmt(SIGNUP_GRANT))}
            </li>
          ))}
        </ul>
      </div>

      {/* Right: what Blot made, the calls it made running it, and the chat
          both came out of. */}
      <div className="flex w-full min-w-0 flex-col gap-4">
        {/* Labels the strip below it. Held right and dimmed: above the fold it
            is a disclosure, not a headline, and it should not compete with the
            ads it labels. */}
        <AiGeneratedPill className="-mb-1 self-end opacity-60" />
        <HeroAdMarquee ads={marquee} />
        <HeroMoveMarquee moves={moves} />
        <HeroChatDemo onOpenSignup={onOpenSignup} />
      </div>
    </div>
  );
}
