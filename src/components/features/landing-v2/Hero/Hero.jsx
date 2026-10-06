"use client";

import { Fragment } from "react";
import { HERO_V2 } from "@/content/landing-v2";
import AiGeneratedPill from "../AiGeneratedPill";
import HeroAdMarquee from "./HeroAdMarquee";
import HeroChatDemo from "./HeroChatDemo";


/**
 * Renders a piece list with its authored line breaks (see HERO_V2.headline).
 *
 * ⚠️ The space goes before the <br>, not after. When the break is hidden
 * (display:none), the two pieces read as one line with a single space between
 * them. Putting the space first means that when the break is shown instead,
 * the space is trailing whitespace at the end of a line, which every browser
 * collapses; after the <br> it would be leading whitespace that indents the
 * next line.
 *
 * The last piece never carries a break, so it never emits a trailing space.
 *
 * `accent` paints a piece plum as a <span> inside the flow, not a separate
 * block, so an accented piece still wraps and sits on whatever line the
 * authored breaks put it on.
 */
function AuthoredLines({ pieces }) {
  return pieces.map((piece, i) => (
    <Fragment key={i}>
      {piece.accent ? (
        <span className="font-medium text-plum">{piece.t}</span>
      ) : (
        piece.t
      )}
      {i < pieces.length - 1 && " "}
      {piece.br === "sm" && <br className="md:hidden" />}
      {piece.br === "md" && <br className="hidden md:block" />}
      {piece.br === "all" && <br />}
    </Fragment>
  ));
}

export default function HeroV2({ onOpenSignup }) {
  const { headline, subhead, marquee, trialNote } = HERO_V2;

  return (
    /**
     * One centered column: headline, subhead, chatbox, ad strip, in that
     * reading order.
     *
     * ⚠️ There is no separate CTA button. HeroChatDemo is a <button> that opens
     * signup and its pill reads "Start for free", so the chatbox is the call
     * to action. A second named button next to it would compete with it.
     *
     * ⚠️ The headline runs large (3.5rem) so the fold reads as a statement
     * rather than a form. If the fold gets tight, take height from the ad
     * strip's clamp, not from the headline.
     *
     * Two widths: text at 3xl so the headline breaks where it should and the
     * subhead keeps a readable measure, the chatbox at 2xl so it reads as a
     * composer rather than a banner.
     */
    <div className="mx-auto flex w-full max-w-6xl flex-col items-center">
      {/* ── Claim ────────────────────────────────────────────────────────── */}
      <div className="flex w-full max-w-3xl flex-col items-center text-center">
        {/* ⚠️ The clamp multiplier (0.115) is tuned to this headline's length
            and deliberately renders three rows on every phone, not two: the
            breaks land on phrase boundaries, and three rows keeps enough size
            contrast against the subhead to read as headline-then-answer rather
            than two paragraphs. Re-measure this coefficient on any copy change,
            it has moved with every past headline length.

            Floor (1.5rem) keeps a readable size down to a ~324px viewport;
            ceiling (2.375rem) stops the formula growing through the 430-767px
            gap below md into a tablet-sized headline. */}
        <h1 className="mb-5 text-[clamp(1.5rem,(100vw-3rem)*0.115,2.375rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink max-[380px]:mb-4 md:mb-6 md:text-[3rem] lg:text-[3.5rem]">
          <AuthoredLines pieces={headline} />
        </h1>

        {/* max-w-2xl inside a 3xl column, so the subhead is narrower than the
            headline above it: a centred paragraph as wide as its own heading
            reads as a second heading.

            ⚠️ 15px below 380px is what makes the authored breaks hold at the
            narrowest phones (see the size/breaks note on HERO_V2.subhead) —
            at 16px the middle line wraps and turns three authored lines into
            four ragged ones.

            No text-balance on either block: balancing optimises for equal line
            widths and would fight breaks chosen for where the sentence joints.

            leading-snug on phones (relaxed at md): this runs three rows on
            every phone, and snug keeps that within the fold's tight height
            budget while staying comfortable to read at 16px.

            19px at md keeps the subhead's size in proportion to the headline
            so it reads as the line that answers it, not a second deck. */}
        <p className="max-w-2xl text-[16px] leading-snug text-slate max-[380px]:text-[15px] md:text-[19px] md:leading-relaxed">
          <AuthoredLines pieces={subhead} />
        </p>
      </div>

      {/* ── The thing to click ───────────────────────────────────────────── */}
      {/* This gap is the fold's one real break: claim above, the thing to
          click below. 72px / 56px keeps it clearly the largest gap in the
          stack, which is what makes the fold read as claim, then action,
          rather than four evenly spaced blocks. */}
      <div className="mt-14 w-full max-w-2xl md:mt-[4.5rem]">
        <HeroChatDemo onOpenSignup={onOpenSignup} />

        {/* The terms of the CTA, not a feature: the card above says "Start for
            free" and this says how long free lasts, sitting with the control
            it qualifies rather than screens down in pricing.

            Small and quiet on purpose. 13px slate is a footnote to the card;
            sized up it competes with the pill it is explaining.

            ⚠️ Four words and stays four words (see HERO_V2.trialNote for why
            "No card required" is deliberately left out).

            If the fold ever gets tight again, take the height from the ad
            strip's clamp (see the note on the h1), not from this line. */}
        <p className="mt-3 text-center text-[13px] text-slate">{trialNote}</p>
      </div>

      {/* ── What it makes ───────────────────────────────────────────────── */}
      {/* Below the chatbox, not above it: the fold runs claim, action,
          evidence, so the strip is what you notice while deciding rather than
          sitting between the reader and the one thing to click.

          Full width, wider than the text above, so the marquee reads as a band
          the page is moving through rather than a component that stops at the
          text column's edge. The pill is held right and dimmed: above the fold
          it is a disclosure, not a headline. */}
      <div className="mt-6 w-full md:mt-10">
        <div className="mb-1 flex justify-end pr-1">
          <AiGeneratedPill className="opacity-60" />
        </div>
        <HeroAdMarquee ads={marquee} />
      </div>
    </div>
  );
}
