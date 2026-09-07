"use client";

import { LockClosedIcon } from "@heroicons/react/24/outline";
import { SCRIPT } from "@/content/onboardingScript";

/**
 * The shape of something Blot has and the visitor has not paid for yet.
 *
 * ⚠️ ONE SHELL BECAUSE THERE ARE THREE WALLS AND THEY HAD THREE LOOKS. The brand
 * kit's buyer section was a bordered card with a lock, a sentence and ghost bars;
 * the page analysis was blurred bars under a centred overlay; the chat's finish
 * card was a sentence and a button with no lock at all. Three doors out of the
 * same flow, asking for the same thing, drawn three ways — which reads as three
 * different mechanisms rather than one consistent boundary.
 *
 * ⚠️ THE BARS ARE FAKE AND THAT IS THE ENTIRE POINT. Nothing behind a wall in
 * this flow is a real sentence hidden with CSS, because a blurred or clipped DOM
 * node still hands its text to anyone who opens devtools. leadStore strips the
 * real content server-side (toPublicAudit, toPublicBrand, toPublicCompetitors)
 * and these draw the SHAPE of what was removed. Never put real content in here.
 *
 * ⚠️ THE BUTTON LABEL COMES FROM THE SCRIPT, NEVER FROM A CALLER. Every door out
 * of this flow says the same words — see the note on SCRIPT.ready.cta. Three
 * hardcoded variants had already drifted apart once.
 */

// Ragged on purpose. Bars of equal width read as a loading skeleton, which
// promises the content is about to arrive on its own.
const SHAPES = ["82%", "66%", "74%", "58%"];

/**
 * @param {object} props
 * @param {number} [props.count]  how many bars to draw, clamped to what looks like a list
 */
export function Ghosts({ count = 3 }) {
  return (
    <ul className="mt-2.5 space-y-1.5" aria-hidden="true">
      {SHAPES.slice(0, Math.max(1, Math.min(count, SHAPES.length))).map((w, i) => (
        <li key={i} className="h-2.5 rounded bg-ink/10" style={{ width: w }} />
      ))}
    </ul>
  );
}

/**
 * @param {object} props
 * @param {string} props.text      what is behind the wall, in one or two sentences
 * @param {React.ReactNode} [props.children]  the shape of it, usually Ghosts
 * @param {boolean} [props.busy]   disables the button while a write is in flight
 * @param {() => void} props.onUnlock
 */
/**
 * ⚠️ THE SIZING IS SET HERE FOR ALL THREE WALLS AND MUST STAY THAT WAY. These
 * cards are the only ask in the whole flow, and they were sitting at the same
 * weight as the body copy around them — a 13px sentence over a 14px button,
 * reading as a footnote rather than as the door out. Everything below is one
 * step up from that: more room inside, a sentence you notice, and a button with
 * enough height to look like the thing you are meant to press.
 *
 * ⚠️ ONE STEP, NOT THREE. The bar is "less, but better" — this has to read as
 * the most important thing on the card without shouting over the report it is
 * asking payment for. Anything louder and it becomes an ad on our own page.
 */
export default function LockedCard({ text, children, busy = false, onUnlock }) {
  return (
    <div className="rounded-xl border border-silver/30 bg-raised p-5">
      <div className="flex items-start gap-3">
        <LockClosedIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-slate" aria-hidden="true" />
        <p className="text-[14.5px] leading-relaxed text-slate">{text}</p>
      </div>

      {children && <div className="mt-5">{children}</div>}

      <button
        type="button"
        onClick={onUnlock}
        disabled={busy}
        className="mt-5 w-full rounded-lg bg-ink px-4 py-3 text-[15px] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {SCRIPT.ready.cta}
      </button>
    </div>
  );
}
