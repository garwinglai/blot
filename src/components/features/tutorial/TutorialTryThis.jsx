"use client";

import { TRY_THIS_TITLE } from "@/lib/tutorial/tutorialScript";
import TutorialCopyPrompt from "./TutorialCopyPrompt";

/**
 * The boxed instruction at the end of a choice: the one thing to act on, after
 * Blot has explained the options above it.
 *
 * Sunk into the page (`bg-sand`, inset shadow) rather than raised like the other
 * cards in the transcript, so it reads as a place the instruction rests, not as
 * another thing to click. `bg-sand` is the ramp's one sunken step (sand → paper
 * → card → raised, see globals.css); the inset shadow alone barely reads in dark
 * mode without that value step.
 *
 * The "@" is picked out because it is the only character in the walkthrough
 * that does something: tagging the product ties the answer to their catalogue.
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
      {/* Under the button, not in the prose above it, since it describes what
          happens after the press. */}
      {promptNote && (
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate">{promptNote}</p>
      )}
    </div>
  );
}
