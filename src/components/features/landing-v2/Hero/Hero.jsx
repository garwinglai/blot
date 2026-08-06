"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { HERO_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import AiGeneratedPill from "../AiGeneratedPill";
import HeroAdMarquee from "./HeroAdMarquee";
import HeroMoveMarquee from "./HeroMoveMarquee";
import HeroChatDemo from "./HeroChatDemo";
import MetaGlyph from "./MetaGlyph";

const fmt = (n) => n.toLocaleString("en-US");

export default function HeroV2({ onOpenSignup }) {
  const { metaEyebrow, headline, subhead, ctaPrimary, proofPoints, marquee, moves } =
    HERO_V2;

  return (
    <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-2 lg:gap-14">
      {/* Left: the pitch and the one thing to do about it. min-w-0 on both
          columns: the marquee track is wider than the viewport, and without it
          the grid track sizes to that and the whole page scrolls sideways. */}
      <div className="flex min-w-0 flex-col items-center text-center lg:items-start lg:text-left">
        <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/50 px-4 py-1.5 shadow-sm backdrop-blur-md">
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/80 md:text-xs">
            {metaEyebrow.pre}
          </span>
          <MetaGlyph className="h-3.5 w-3.5 text-[#0081FB]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/80 md:text-xs">
            {metaEyebrow.post}
          </span>
        </div>

        <h1 className="mb-5 text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] text-ink md:text-[2.75rem]">
          {headline.pre}
          <span className="text-plum">{headline.accent}</span>
          {headline.post}
        </h1>

        <p className="mb-8 max-w-xl text-[15px] leading-relaxed text-slate md:text-[17px]">
          {subhead}
        </p>

        <button
          onClick={onOpenSignup}
          className="w-full rounded-lg bg-coal px-8 py-4 text-base font-medium text-cream transition-all duration-200 hover:opacity-90 sm:w-auto"
        >
          {ctaPrimary}
        </button>

        {/* One per line on mobile, block-centered but left-aligned. Wrapped as
            a centered row, four of these break 2/1/1 and the ragged edge reads
            as a mistake. */}
        <ul className="mt-5 mx-auto flex w-fit flex-col items-start gap-y-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-5 lg:justify-start">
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
