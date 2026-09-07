"use client";

import { SCRIPT } from "@/content/onboardingScript";
import LockedCard from "@/components/features/onboarding/LeadPanel/LockedCard";
import BlotMark from "@/components/features/landing-v2/BlotMark";

/**
 * The one door out, in the chat column.
 *
 * ⚠️ IT NOW LOOKS LIKE THE OTHER TWO WALLS, AND IT WAS THE ODD ONE OUT. This was
 * a sentence and a button in a plain card: no lock, no shape, nothing saying
 * there was anything behind it. The panel beside it draws a lock and the outline
 * of what is held back, so the same request read as two different asks depending
 * on which column you happened to be looking at. See LockedCard.
 *
 * ⚠️ NO SECOND ACTION. There is deliberately nothing beside this button: no
 * "maybe later", no "email it to me". They already gave us the email at step
 * one, which is exactly what pays for a visitor who leaves here.
 */

/**
 * @param {object} props
 * @param {number} [props.lockedCount]  findings held back, when a full read was made
 * @param {boolean} [props.read]  whether the page was actually READ. False before
 *   signup, where the flow only measures load time — see readLeadPageSpeed.
 */
export default function FinishSignupCard({ lockedCount, read = true, onFinish, busy }) {
  const count = Number(lockedCount) || 0;

  /**
   * ⚠️ NO GHOST BARS, AND THE PAGE WALL HAS NOW DROPPED ITS OWN. Both cards are
   * a lock, a sentence and a button. What they offer is not the outline of a
   * withheld artifact any more, it is a thing you can go and do — read the page
   * per campaign, or talk to the thing you have been talking to. A sketch of
   * either would be drawing something that does not exist yet.
   * LockedCard renders no body when it is given no children.
   */
  return (
    <div className="mt-2">
      <LockedCard
        /* ⚠️ THE ZERO CASE FORKS ON WHETHER WE LOOKED, NOT JUST ON THE COUNT.
           `wall.none` says "nothing on your page needs fixing", which is a real
           result after a real read and a lie before one — and since the
           pre-signup flow stopped making findings, zero is what EVERY visitor
           gets. It shipped saying that to all of them for a day. */
        text={
          count > 0 ? SCRIPT.wall.some(count) : read ? SCRIPT.wall.none : (
            <>
              {SCRIPT.ready.nextStep},{" "}
              {/* ⚠️ THE MARK STANDS IN FOR THE NAME, so it is punctuated as part
                  of the sentence rather than parked after it — the comma and the
                  full stop are this component's because the string stops short
                  on purpose (see SCRIPT.ready.nextStep).

                  ⚠️ THE WRAPPER IS WHAT KEEPS IT ON THE LINE, AND IT IS NOT
                  TIDINESS. globals.css carries `:root.dark .logo-dark { display:
                  block }` at specificity (0,2,0), which beats any `inline-block`
                  utility handed to BlotMark's className at (0,1,0) — so in dark
                  mode the mark took a line of its own and pushed the full stop
                  onto a third. An inline-block box around it flows with the text
                  and cannot be out-specified, because the block element is now
                  inside it rather than fighting it.

                  ⚠️ `alt=""` BECAUSE THE SENTENCE ALREADY NAMES THE SPEAKER. A
                  screen reader reading "...the advertising mastermind, Blot." is
                  right; reading "Blot Blot" is what happens if this is given a
                  label. BlotMark ships both marks and lets CSS pick, so it
                  survives the theme swap — see the note on that file. */}
              <span className="inline-block h-[17px] w-[17px] align-[-0.2em]">
                <BlotMark alt="" size={17} className="h-full w-full" />
              </span>.
            </>
          )
        }
        busy={busy}
        onUnlock={onFinish}
      />
    </div>
  );
}
