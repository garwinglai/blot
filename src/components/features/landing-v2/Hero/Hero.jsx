"use client";

import { Fragment } from "react";
import { HERO_V2 } from "@/content/landing-v2";
import AiGeneratedPill from "../AiGeneratedPill";
import HeroAdMarquee from "./HeroAdMarquee";
import HeroChatDemo from "./HeroChatDemo";


/**
 * Renders a piece list with its authored line breaks (see HERO_V2.headline).
 *
 * ⚠️ THE SPACE GOES BEFORE THE <br>, NOT AFTER. A break that is display:none at
 * the current width has to leave the two pieces reading as one line with a
 * single space between them; putting the space first means that when the break
 * IS shown, the space is trailing whitespace at the end of a line, which every
 * browser collapses. After the <br> it would instead be leading whitespace on
 * the next line and would indent it by a space.
 *
 * The last piece never carries a break, so it never emits a trailing space.
 *
 * `accent` paints a piece plum. It is a <span> INSIDE the flow rather than a
 * separate block, so an accented piece still wraps and still sits on whatever
 * line the authored breaks put it on.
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
    </Fragment>
  ));
}

export default function HeroV2({ onOpenSignup }) {
  const { headline, subhead, marquee, trialNote } = HERO_V2;

  return (
    /**
     * ⚠️ ONE CENTRED COLUMN. This was a two-column grid — pitch on the left,
     * ads and chat on the right — and the fold is now a single stack down the
     * middle: headline, subhead, chatbox, ad strip. No eyebrow and no logo
     * row; the logos moved to their own band under the hero so the ads could
     * have the fourth slot.
     *
     * ⚠️ THE STACK IS ALSO THE READING ORDER, WHICH THE GRID NEVER WAS. Split in
     * two, the ads and the chatbox sat beside the claim rather than after it, so
     * there was no answer to "in what order should I take this in" — the eye
     * picked. Centred, the argument runs claim, then proof, then the thing to
     * click, and each one is under the last.
     *
     * ⚠️ THERE IS NO SEPARATE CTA BUTTON ANY MORE. HeroChatDemo is a <button>
     * that opens signup and its pill now reads "Start for free", so the chatbox
     * IS the call to action. A second named button next to it would be two
     * controls competing to be the obvious one.
     *
     * ⚠️ THE TYPE IS LARGER THAN IT WAS AND STAYS THAT WAY. It went up when
     * the ad strip briefly left the fold, and the strip has since come back —
     * but under the chatbox rather than above it, and with the logo row gone
     * to pay for it. A 3.5rem headline is what makes this fold read as a
     * statement rather than a form; shrinking it back is not how to find
     * height if this gets tight again. Take it from the strip's clamp.
     *
     * Two widths now, not three: text at 3xl so the headline breaks where it
     * should and the subhead keeps a readable measure, and the chatbox at 2xl
     * so it reads as a composer rather than a banner.
     */
    <div className="mx-auto flex w-full max-w-6xl flex-col items-center">
      {/* ── Claim ────────────────────────────────────────────────────────── */}
      <div className="flex w-full max-w-3xl flex-col items-center text-center">
        {/* ⚠️ 0.115, AND IT DELIBERATELY RENDERS THREE ROWS ON EVERY PHONE.

            The headline is 42 characters. Sweeping the compiled page at
            360/375/390/430, the two-row band tops out at 0.093 and breaks to
            three at 0.095 — identical at every width. So the choice is real:
            two rows at ~31px, or three at the 38px ceiling.

            Three wins on this string. The breaks land on phrase boundaries
            ("The AI agent / for founders / running Meta Ads"), so each row is a
            unit rather than a fragment. And at 31px the headline sits only 1.6x
            the 19px subhead, close enough that the fold reads as two paragraphs
            instead of a headline and an answer; at 38px the ratio is 2x and the
            hierarchy holds.

            ⚠️ RE-MEASURE ON ANY COPY CHANGE. The last three headlines here were
            71, 33 and 42 characters and the coefficient moved every time
            (0.087 -> 0.115 -> 0.115). The fold is tighter than it was: this
            column no longer shares the screen with a second one, so every row
            the headline gains is paid for by the ad strip's height clamp.

            Clamped at both ends: the 1.5rem floor keeps a readable size down to
            a ~324px viewport, and the 2.375rem ceiling stops the formula growing
            through the 430-767px gap below md into a tablet-sized headline. */}
        <h1 className="mb-5 text-[clamp(1.5rem,(100vw-3rem)*0.115,2.375rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink max-[380px]:mb-4 md:mb-6 md:text-[3rem] lg:text-[3.5rem]">
          <AuthoredLines pieces={headline} />
        </h1>

        {/* max-w-2xl inside a 3xl column, so the subhead is narrower than the
            headline above it. A centred paragraph as wide as its own heading
            reads as a second heading; pulling it in gives the block a shape.

            ⚠️ 15px BELOW 380px, AND THAT IS WHAT MAKES THE AUTHORED BREAKS
            HOLD. The middle phone line measures 323px at 16px against 312px
            of usable width at 360, so it wrapped and turned three authored
            lines into four ragged ones. 15px puts it at 305px. See the note
            on HERO_V2.subhead — the size and the breaks are a pair.

            No text-balance on either block any more: balancing optimises for
            equal line WIDTHS and would fight breaks chosen for where the
            sentence actually joints.

            ⚠️ leading-snug ON PHONES, relaxed from md. This runs to THREE rows
            on every phone, and at relaxed (1.625) that is 78px of the tightest
            fold on the site for one sentence. Snug (1.375) is 66px and still
            comfortable at 16px; the extra 12px goes to the gap below, which is
            the fold's one real break and was reading level with the gap under
            the card. Desktop keeps relaxed — it has the room, and a wider
            measure needs the leading more.

            ⚠️ 19px at md, down from 21. Against a 56px headline the larger
            size put the two within 2.7x of each other and the subhead started
            reading as a second deck rather than as the line that answers the
            headline. It also bought back the ~10px the mention row above the
            chat card needs to clear this paragraph. */}
        <p className="max-w-2xl text-[16px] leading-snug text-slate max-[380px]:text-[15px] md:text-[19px] md:leading-relaxed">
          <AuthoredLines pieces={subhead} />
        </p>
      </div>

      {/* ── The thing to click ───────────────────────────────────────────── */}
      {/* ⚠️ THIS GAP IS NOW PURELY THE FOLD'S ONE REAL BREAK — claim above, the
          thing to click below — and it used to be more than that. The mention
          picker hung off the top of the chat card into this space, so the gap
          also had to clear a 40px row plus its 12px margin; that is why it ran
          80px at md. With the picker gone the clearance requirement went with
          it, and the gap is sized by rhythm alone.

          72px / 56px keeps it clearly the largest gap in the stack (the others
          are ~20px and ~47px), which is what makes the fold read as claim, then
          action, rather than as four evenly spaced blocks. */}
      <div className="mt-14 w-full max-w-2xl md:mt-[4.5rem]">
        <HeroChatDemo onOpenSignup={onOpenSignup} />

        {/* ⚠️ THE TERMS OF THE CTA, NOT A FEATURE. The card above says "Start
            for free" and this says how long free lasts, which is the question
            that word provokes in a reader who has met the word before. It sits
            with the control it qualifies rather than four screens down in the
            pricing section, which is where this claim used to live alone.

            ⚠️ SMALL AND QUIET ON PURPOSE. 13px slate is a footnote to the card,
            and it has to stay one: sized up it starts competing with the pill
            it is explaining, and a fold with two things asking to be read last
            has neither.

            ⚠️ IT IS FOUR WORDS AND STAYS FOUR WORDS. It shipped as "7 day free
            trial. No card required." and the second sentence came out the same
            day, here and in the closing CTA and the refund FAQ — see the ⚠️ on
            HERO_V2.trialNote for why. A footnote that grows a second promise is
            how this line gets to be something the page has to walk back.

            Costs the fold ~30px, taken from nothing: the gap below is the ad
            strip's own mt-6/mt-10 and is unchanged. If the fold ever gets tight
            again the height still comes out of the strip's clamp, not out of
            the headline (see the ⚠️ on the h1) and not out of this line. */}
        <p className="mt-3 text-center text-[13px] text-slate">{trialNote}</p>
      </div>

      {/* ── What it makes ───────────────────────────────────────────────── */}
      {/* ⚠️ BELOW THE CHATBOX, NOT ABOVE IT. The strip has been three places in
          this fold and the order is the argument each time. Above the chatbox it
          was the second thing read, so the fold ran claim, proof, action — and
          the ad strip, which is the least important of Blot's jobs, sat between
          the reader and the one thing to click.

          Under it, the fold runs claim, action, evidence: the chatbox is the
          third thing and the strip is what you notice while deciding. It also
          gives the ads a job they can actually do here, which is to be glanced
          at rather than studied.

          Full width, wider than the text above, because a marquee that stops at
          the text column's edge reads as a component rather than as a band the
          page is moving through. The pill is held right and dimmed: above the
          fold it is a disclosure, not a headline. */}
      <div className="mt-6 w-full md:mt-10">
        <div className="mb-1 flex justify-end pr-1">
          <AiGeneratedPill className="opacity-60" />
        </div>
        <HeroAdMarquee ads={marquee} />
      </div>
    </div>
  );
}
