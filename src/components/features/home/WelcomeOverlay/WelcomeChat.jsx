"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { CHAT_EXAMPLES } from "./tourContent";

/**
 * The right column, and the point of the whole page: the four steps on the left
 * are optional context, chat is the product. It gets its own card so it reads
 * as the destination rather than a fifth step.
 *
 * "Go to chat" is one of the two doors out of the tour (New chat is the other),
 * which is why it is the only filled button on the page.
 */
export default function WelcomeChat({ onGoToChat }) {
  // ⚠️ bg-raised, NOT bg-sand/40. This was a RECESSED card back when the tour
  // sat on bg-paper — a step below its ground. The tour is on bg-sand now (it
  // covers the chat column, which is the page ground), and nothing recesses
  // below the bottom of the ramp, so the fill was doing nothing. Lifted to the
  // same step as the review cards beside it.
  return (
    <aside className="rounded-xl border border-slate/20 bg-raised p-5 flex flex-col">
      {/* Same size and weight as "How it works" beside it — the two are peers,
          one per column, and the step titles below sit a rung under both. */}
      <h2 className="text-[15px] font-semibold text-ink mb-2">Everything happens in chat</h2>
      <p className="text-[13px] leading-relaxed text-slate">
        Don&apos;t sweat filling everything in first. Blot asks, and points you
        where to go, when it needs to know more.
      </p>

      <p className="mt-4 text-[13px] font-medium text-ink">You can just ask Blot to:</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {CHAT_EXAMPLES.map((example) => (
          <li key={example} className="flex gap-2 text-[13px] leading-relaxed text-slate">
            <span className="text-plum/60" aria-hidden="true">
              &bull;
            </span>
            {example}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={onGoToChat}
        className="mt-5 inline-flex items-center justify-center gap-2 rounded-full bg-plum px-5 py-2.5 text-sm font-medium text-paper
          hover:bg-plum/90 focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none transition-colors group"
      >
        Go to chat
        <ArrowRightIcon className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </button>
    </aside>
  );
}
