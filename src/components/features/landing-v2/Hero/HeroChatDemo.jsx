"use client";

import { ArrowUpIcon } from "@heroicons/react/24/solid";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import HeroChatPrompts from "./HeroChatPrompts";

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
          {/* One row: the prompts take the width that is left and the send
              button sits at the bottom right of it, which is where a composer
              puts it. It had a row of its own for a while, and a 40px control
              alone on a line under the text is not what a chat box looks like —
              it read as a card with a button stapled underneath.

              items-end, so the button aligns with the BOTTOM of the prompt
              stack rather than its middle. That is the line a real composer
              anchors to, and it is what makes the empty space above the button
              read as room to type rather than as a gap.

              ⚠️ THE BUTTON EATS 52px OF EVERY PROMPT (40px plus the gap), and
              the prompts are truncated rather than wrapped, so that width comes
              straight off the end of the longest sentence. The lines in
              heroChatContent are measured against what is LEFT here, not
              against the card. Re-measure both together.

              Spans and paragraphs, no buttons, and the row inherits the card's
              aria-hidden. The whole card is one control, so nothing may nest
              inside it. */}
          <div className="flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <HeroChatPrompts />
            </div>

            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper text-ink">
              <ArrowUpIcon className="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
