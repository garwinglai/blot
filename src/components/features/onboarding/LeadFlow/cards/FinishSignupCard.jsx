"use client";

import { SCRIPT } from "@/content/onboardingScript";
import LockedCard from "@/components/features/onboarding/LeadPanel/LockedCard";
import BlotMark from "@/components/features/landing-v2/BlotMark";

/**
 * The one door out, in the chat column. It uses LockedCard so it matches the
 * walls in the panel.
 *
 * No second action beside the button. The visitor already gave their email at
 * step one.
 */

/**
 * @param {object} props
 * @param {number} [props.lockedCount]  findings held back, when a full read was made
 * @param {boolean} [props.read]  whether the page was actually READ. False before
 *   signup, where the flow only measures load time — see readLeadPageSpeed.
 */
export default function FinishSignupCard({ lockedCount, read = true, onFinish, busy }) {
  const count = Number(lockedCount) || 0;

  // No ghost bars. LockedCard renders no body when it is given no children.
  return (
    <div className="mt-2">
      <LockedCard
        /* ⚠️ The zero case forks on whether the page was read. `wall.none` says
           nothing needs fixing, which is only true after a real read. */
        text={
          count > 0 ? SCRIPT.wall.some(count) : read ? SCRIPT.wall.none : (
            <>
              {SCRIPT.ready.nextStep},{" "}
              {/* The mark stands in for the name, so this component supplies the
                  comma and full stop. SCRIPT.ready.nextStep stops short on purpose.

                  ⚠️ The inline-block wrapper keeps the mark on the line.
                  globals.css sets `:root.dark .logo-dark { display: block }`,
                  which out-specifies any utility on BlotMark's className, so
                  without the wrapper the mark breaks onto its own line in dark
                  mode.

                  `alt=""` because a label here makes a screen reader say "Blot"
                  twice. */}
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
