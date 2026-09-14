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
// The scroll is continuous, not timed, so a reader who waits a beat gets the
// next line instead of having to catch it. It is the third moving thing in the
// fold, and it runs slower than the other two on purpose, so it reads as the
// calm one.
//
// Full sentences, not a static list of chips: "@" and "#" only mean anything
// inside a sentence, and the composer's two triggers are the part of Blot
// that is least guessable from the outside.
export default function HeroChatDemo({ onOpenSignup }) {
  // ⚠️ One source for the label. It reads HERO_V2.ctaPrimary rather than a
  // literal, because it must never drift from the nav's button or the pricing
  // cards'.
  const ctaLabel = HERO_V2.ctaPrimary;

  return (
    // ⚠️ `group` exists for the press and nothing else. The hit area is the
    // whole card, but the thing a reader believes they are pressing is the
    // pill, so the card's `:active` drives the pill's squish (PRESS_IN_GROUP)
    // rather than the pill owning its own.
    //
    // The card itself does not move. Scaling a 500px card carrying a rotating
    // glow ring and a typing line reads as the page lurching; the 3% on the
    // small pill inside it reads as a button going down.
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
              button sits at the bottom right, where a real composer puts it.

              ⚠️ items-center, not items-end. The typewriter is one sentence in
              a box that reserves two rows of height (see HeroChatTypewriter),
              so bottom-aligning it pushes the text down against the button and
              leaves the reserved row as a visible gap above. Centred, the
              sentence holds the card's optical middle at one row or two.

              ⚠️ The pill eats about 145px of the typed line from md up. The
              typewriter wraps rather than truncating, so the cost is a second
              row rather than an ellipsis.

              Spans and paragraphs, no buttons, and the row inherits the card's
              aria-hidden. The whole card is one control, so nothing may nest
              inside it. */}
          {/* Stacked on phones, side by side from md, so the prompts get the
              card's full width instead of truncating against a named pill. */}
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
            <div className="w-full min-w-0 md:flex-1">
              <HeroChatTypewriter />
            </div>

            {/* This is the page's only named CTA. A bare circular arrow reads
                as "submit what I typed", and there is nothing to submit here.

                ⚠️ rounded-xl, not rounded-full: a full pill inside a card with
                its own soft rounded border reads as a status chip rather than
                the control the fold is built around. 12px radius matches the
                product's button shape (StartCta is rounded-md).

                The pulse (`.hero-cta-pulse` in globals.css) animates the ring,
                not the button's own scale, since a control changing size on a
                loop next to an already-animating sentence reads as unstable.

                ⚠️ cream/coal, not paper/ink. This pill sits on `bg-coal`, one
                of the palette's fixed anchors (dark in both themes). A themed
                token like `paper` would be white here and near-black on the
                same card in dark mode, since it flips with the page theme
                while the card doesn't. Pick the colour by the local surface,
                not the page theme.

                Still a <span>, not a <button>. The whole card is one control,
                and a nested button would be a second focus stop announcing
                the same action twice. */}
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
