"use client";

import { ArrowUpIcon } from "@heroicons/react/24/solid";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { HERO_CHAT_PILLS } from "./heroChatContent";

// Matches the platform composer's masked border ring.
const RING_RADIUS = "12px 12px 12px 0";

// Landing-safe replica of the /home chat composer, showing what you can ask for
// as suggestion chips. Decorative — the whole card is a single control that
// opens signup, so it never dead-ends.
//
// This used to cycle three example prompts on a 5.5s fade. The chips replaced it
// for two reasons. A rotating line shows one capability at a time, so a visitor
// saw whichever one their timing gave them and never knew about the other two.
// And the motion sat above the fold beside two other moving strips, competing
// for attention with the headline it was supposed to support. Static chips say
// more, in less time, without asking to be watched.
//
// It also used to carry a second row under the text — @ and # triggers and a
// model picker — which cost a whole row of the fold to show three affordances
// nobody can use on a landing page. Only the send button survived, and it moved
// up beside the chips rather than holding a row of its own.
export default function HeroChatDemo({ onOpenSignup }) {
  return (
    <button
      type="button"
      onClick={onOpenSignup}
      aria-label="Sign up to try Blot"
      className="block w-full text-left"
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
          className="relative border border-slate/50 bg-coal px-5 py-4 shadow-xl shadow-ink/10"
          style={{ borderRadius: RING_RADIUS }}
        >
          {/* The send button is the LAST item of the same wrapping row as the
              chips, not a column beside them. As a sibling column it reserved
              40px plus a gap on every line, so the chips never got the full
              width and the row above the button sat half empty. Wrapped in with
              them and pushed over by ml-auto, it takes the leftover of whatever
              the last row is, and lands bottom right either way.

              The chips are half-width on phones and auto from sm, and that swap
              is load-bearing. A 360px card is 272px wide inside its padding
              while "Research competitors" alone measures 158px, so left to size
              themselves the chips go one per line and the card grows to four
              rows. basis-[calc(50%-0.25rem)] holds the 2x2 at any phone width by
              fixing the column and letting a long label wrap to two lines INSIDE
              its chip. From sm there is room for real chips, so they go back to
              sizing to their text and the row fills properly.

              Spans, not buttons, and the row inherits the card's aria-hidden.
              The whole card is one control, so nothing may nest inside it. */}
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {HERO_CHAT_PILLS.map((pill) => (
              <span
                key={pill}
                className="flex min-w-0 basis-[calc(50%-0.25rem)] items-center justify-center rounded-full border border-slate/40 px-3 py-1.5 text-center text-cream/90 sm:inline-block sm:basis-auto sm:text-left"
              >
                {pill}
              </span>
            ))}

            <span className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper text-ink">
              <ArrowUpIcon className="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
