"use client";

import { SCRIPT } from "@/content/onboardingScript";
import LockedCard from "./LockedCard";

/**
 * What the page read looks like from outside. It uses LockedCard so it matches
 * the wall on the Brand kit tab.
 *
 * A legacy full audit shows its finding count through SCRIPT.wall.some. Before
 * signup there are no findings, because the page is measured rather than read
 * (see readLeadPageSpeed).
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
      /* ⚠️ The zero branch forks on whether the page was read. `wall.none` says
         nothing needs fixing, which is only true after a real read. */
      text={total > 0 ? SCRIPT.wall.some(total) : read ? SCRIPT.wall.none : SCRIPT.wall.pending}
      onUnlock={onUnlock}
    />
  );
}
