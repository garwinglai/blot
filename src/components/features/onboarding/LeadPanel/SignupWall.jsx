"use client";

import { SCRIPT } from "@/content/onboardingScript";
import LockedCard from "./LockedCard";

/**
 * What the page read looks like from outside.
 *
 * ⚠️ IT USED TO BE ITS OWN DESIGN AND NOW IT IS THE BRAND KIT'S. This was blurred
 * ghost rows under an absolutely positioned overlay, with the lock, the sentence
 * and the button floating in the middle of it — a different mechanism, visually,
 * from the wall on the Brand kit tab, which is a plain card with the lock and the
 * sentence at the top. Two walls in the same panel asking for the same signup
 * should not look like two different products. See LockedCard.
 *
 * ⚠️ THE SENTENCE IS THE WHOLE CARD NOW, AND THE GHOST BARS WENT WITH THE
 * COLUMNS. It has been a blurred overlay, then a single ghost list, then two
 * columns of them, and each version drew the shape of something to make the wall
 * feel like it was holding a real thing back. It does not need to: the sentence
 * says exactly what happens inside and when, which is a stronger claim than an
 * outline of it. Owner's call, and the right one — the bars were the decoration,
 * not the argument.
 *
 * ⚠️ THE COUNT SURVIVES IN THE TEXT, WHICH IS WHY THE SEVERITY LINE COULD GO. A
 * legacy full audit still reads "I found 4 recommendations to improve your site"
 * through SCRIPT.wall.some, so the number a real read produced is still on
 * screen. Before signup there are none to report, because the page is measured
 * rather than read — see readLeadPageSpeed.
 */

/**
 * @param {object} props
 * @param {number} [props.total]   how many findings are behind the wall
 * @param {boolean} [props.read]   whether the page was actually READ yet. False
 *   before signup, where the flow only measures load time.
 */
export default function SignupWall({ total = 0, read = true, onUnlock }) {
  return (
    <LockedCard
      /* ⚠️ THE ZERO BRANCH FORKS ON WHETHER WE LOOKED, NOT JUST ON THE COUNT.
         `wall.none` says "nothing on your page needs fixing", which is a real
         result after a real read and a lie before one — and since the pre-signup
         flow stopped making findings, zero is what every visitor gets. It
         shipped saying that to all of them for a day. */
      text={total > 0 ? SCRIPT.wall.some(total) : read ? SCRIPT.wall.none : SCRIPT.wall.pending}
      onUnlock={onUnlock}
    />
  );
}
