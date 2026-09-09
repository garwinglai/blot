"use client";

import { ArrowUpIcon } from "@heroicons/react/24/solid";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import HeroChatTypewriter from "./HeroChatTypewriter";
import { HERO_V2 } from "@/content/landing-v2";
import { PRESS_IN_GROUP } from "../press";

// Matches the platform composer's masked border ring.
const RING_RADIUS = "12px 12px 12px 0";

// Landing-safe replica of the /home chat composer, showing what you can ask it
// for as a slow vertical scroll of real prompts. Decorative — the whole card is
// a single control that opens signup, so it never dead-ends.
//
// ⚠️ THIS CARD HAS BEEN MOTION AND THEN STATIC AND IS NOW MOTION AGAIN. It began
// as three prompts on a 5.5s cross-fade, which was replaced by four static chips
// on two arguments worth keeping in mind: a rotating line shows one capability
// at a time, so a visitor saw whichever their timing gave them, and the motion
// sat above the fold beside two other moving strips.
//
// The scroll answers the first properly — it is continuous rather than timed, so
// nothing is ever being hidden to show something else, and a reader who waits a
// beat gets the next line instead of having to catch it. The second is a real
// cost, accepted: this is the third moving thing in the right column. It is
// slower than both of the others on purpose, so it reads as the calm one.
//
// What the chips could not do is show a SENTENCE. "@" and "#" only mean anything
// inside one, and the composer's two triggers are the part of Blot that is least
// guessable from the outside.
//
// It also used to carry a second row under the text — @ and # triggers and a
// model picker — which cost a whole row of the fold to show three affordances
// nobody can use on a landing page. The triggers are back, but as language in
// the prompts rather than as buttons nobody can press.
export default function HeroChatDemo({ onOpenSignup }) {
  // ⚠️ ONE SOURCE FOR THE LABEL. It reads HERO_V2.ctaPrimary rather than a
  // literal, because this is now the fold's only CTA and it must never drift
  // from the nav's button or the pricing cards'.
  const ctaLabel = HERO_V2.ctaPrimary;

  return (
    // ⚠️ `group` EXISTS FOR THE PRESS AND NOTHING ELSE. The hit area is the
    // whole card, but the thing a reader believes they are pressing is the
    // pill, so the card's `:active` drives the pill's squish (PRESS_IN_GROUP)
    // rather than the pill owning its own — the pill is a span with no pointer
    // state of its own, and pressing the card anywhere still has to answer.
    //
    // The CARD does not move. Scaling a 500px card that is already carrying a
    // rotating glow ring and a typing line reads as the page lurching; the 3%
    // on one small pill inside it reads as a button going down.
    <button
      type="button"
      onClick={onOpenSignup}
      aria-label="Sign up to try Blot"
      className="group block w-full text-left"
    >
      <div className="relative" aria-hidden="true">
        <div
          className="pointer-events-none absolute -inset-[1.5px] p-[2px]"
          style={{
            borderRadius: RING_RADIUS,
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        >
          <GlowEffect
            colors={GLOW_COLORS}
            mode="rotate"
            blur="none"
            duration={5}
            style={{ borderRadius: RING_RADIUS }}
          />
        </div>

        <div
          className="relative border border-slate/50 bg-coal px-4 py-3.5 shadow-xl shadow-ink/10 md:px-5 md:py-4"
          style={{ borderRadius: RING_RADIUS }}
        >
          {/* One row: the prompts take the width that is left and the send
              button sits at the bottom right of it, which is where a composer
              puts it. It had a row of its own for a while, and a 40px control
              alone on a line under the text is not what a chat box looks like —
              it read as a card with a button stapled underneath.

              ⚠️ items-CENTER, not items-end. Bottom alignment was right when
              this held a three-row rolodex: the button sat on the last line
              the way a real composer's send button anchors to the bottom of a
              growing textarea. The typewriter is ONE sentence in a box two
              rows tall, so bottom-aligning it pushed the text down against
              the button and left the reserved row as a visible gap above —
              the line read as sitting on the floor of the card rather than in
              the middle of it. Centred, the sentence holds the card's optical
              middle at one row or two.

              ⚠️ THE PILL EATS ABOUT 145px OF THE TYPED LINE from md up. The
              typewriter WRAPS rather than truncating, so the cost is a second
              row rather than an ellipsis — which is why the line reserves two
              rows of height at all times (see HeroChatTypewriter). Below md
              the card stacks and the sentence gets the full width.

              Spans and paragraphs, no buttons, and the row inherits the card's
              aria-hidden. The whole card is one control, so nothing may nest
              inside it. */}
          {/* ⚠️ STACKED ON PHONES, SIDE BY SIDE FROM md. Naming the button took
              it from a 40px circle to a ~133px pill, which on a 390px screen
              left the prompts about 150px — every one of the six truncated, all
              three visible lines ending in an ellipsis at once, which reads as
              broken rather than as overflow. Stacked, the prompts get the card's
              full width and all six fit.

              It also makes the CTA a full-width control on the size where a
              full-width control is the right shape. The old warning against a
              button on its own row was written when the button was an unlabelled
              circle: a 40px glyph alone on a line looked stapled on, a named
              full-width pill reads as the thing to tap. */}
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
            <div className="w-full min-w-0 md:flex-1">
              <HeroChatTypewriter />
            </div>

            {/* ⚠️ THIS IS THE PAGE'S ONLY NAMED CALL TO ACTION NOW. The
                separate "Start for free" button under the subhead is gone with
                the centred fold, so the entry point is this card — and a bare
                circular arrow does not say what clicking it does. A round send
                glyph means "submit what I typed", and there is nothing to
                submit here; it was promising a composer the page cannot honour
                until you have an account.

                ⚠️ rounded-XL, NOT rounded-full, AND IT IS THE POINT OF THE
                SHAPE. A full pill inside a card whose own border is a soft
                rounded rectangle read as a chip — a status, something the
                card was telling you — rather than as the control the whole
                fold is built around. A 12px radius is the shape of a button
                in this product (StartCta is rounded-md), so it reads as one.
                It also went up a step in size and weight: 14px semibold on
                20px of horizontal padding, against 13px medium on 16px.

                The pulse is a breathing ring, defined in globals.css — see
                `.hero-cta-pulse`. It is on the ring, not on the button's own
                scale: a control that changes SIZE on a loop makes the text
                beside it look unstable, and this one sits inline with a
                sentence that is already animating.

                ⚠️ cream/coal, NOT paper/ink. This pill sits on the chat
                card, and that card is `bg-coal` — one of the palette's two
                FIXED anchors, dark in both themes. A themed token painted on
                a fixed anchor is a light-mode bug waiting to happen: paper
                resolves to #f5f4f7 in light and #151419 in dark, so the pill
                would be white here and near-black on the same coal card
                there. cream is white in both, which is what a control on a
                permanently dark surface needs. Pick the colour by the LOCAL
                surface, not the page theme.

                Still a <span>, not a <button>. The whole card is one control
                (see the wrapper above) and a nested button would be a second
                focus stop announcing the same action twice. It is styled as a
                pill and behaves as part of the card's own hit area. */}
            <span
              className={`hero-cta-pulse flex shrink-0 self-end items-center justify-center gap-1.5 rounded-xl bg-cream px-5 py-3 text-[14px] font-semibold text-coal transition-transform duration-200 md:self-auto md:px-6 ${PRESS_IN_GROUP}`}
            >
              {ctaLabel}
              <ArrowUpIcon className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
