"use client";

import { TRY_THIS_TITLE } from "@/lib/tutorial/tutorialScript";
import TutorialCopyPrompt from "./TutorialCopyPrompt";

/**
 * The boxed instruction at the end of a choice.
 *
 * ⚠️ IT IS A BOX BECAUSE IT IS THE ONE THING TO ACT ON. Everything above it is
 * Blot explaining the options; this is the sentence that says go and type
 * something. In flat prose it read as a fifth paragraph and people finished the
 * block without doing anything.
 *
 * ⚠️ IT IS SUNK INTO THE PAGE RATHER THAN RAISED OFF IT. Every other container in
 * the transcript is a card sitting on the surface — the action cards, the unlock
 * list, the dock — and one more of those reads as a fourth thing to click. A well
 * reads as part of the page holding something, which is what this is: a place the
 * instruction rests, not a control. Owner's call 2026-09-10.
 *
 * ⚠️ `bg-sand`, NOT A CUSTOM COLOUR, BECAUSE THE RAMP ALREADY HAS A SUNKEN STEP.
 * sand → paper → card → raised runs from sunken to floating in both themes (see
 * globals.css), so the hole is one step DOWN from the column it is cut into and
 * the copy button inside it is one step up, back at `paper`. The inner shadow is
 * what sells the edge; the value step is what makes it read in dark mode, where a
 * shadow alone is nearly invisible.
 *
 * ⚠️ THE "@" IS PICKED OUT, because it is the only character in the walkthrough
 * that does something. Tagging the product is what makes the answer about their
 * catalogue rather than about a noun they typed, and it is the single mechanic
 * most likely to be missed.
 */
export default function TutorialTryThis({ lines, prompt, promptNote }) {
  if (!lines?.length) return null;
  return (
    <div
      className="mt-3 rounded-xl border border-silver/25 bg-sand p-3.5
        shadow-[inset_0_2px_5px_rgba(0,0,0,0.09)]
        dark:shadow-[inset_0_2px_7px_rgba(0,0,0,0.55)]"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
        {TRY_THIS_TITLE}
      </p>
      <div className="mt-1.5 space-y-1">
        {lines.map((line) => (
          <p key={line} className="text-[14px] leading-relaxed text-ink">
            {line.split(/(@)/).map((part, i) => (part === "@" ? (
              <code
                key={`${line}-${i}`}
                className="rounded bg-plum/15 px-1 py-0.5 font-mono text-[13px] font-semibold text-plum"
              >
                @
              </code>
            ) : part))}
          </p>
        ))}
      </div>
      {/* The words to take to the composer. See TutorialCopyPrompt. */}
      {prompt && <TutorialCopyPrompt text={prompt} />}
      {/* ⚠️ UNDER THE BUTTON, NOT IN THE PROSE ABOVE IT. It is about what happens
          AFTER the press, so it belongs to the button — and the one place it has
          to be read is the moment somebody is deciding whether to wait. */}
      {promptNote && (
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate">{promptNote}</p>
      )}
    </div>
  );
}
