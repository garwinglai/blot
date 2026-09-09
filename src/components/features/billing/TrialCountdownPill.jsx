"use client";

import { useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useTrialStatus } from "@/hooks/billing/useTrialStatus";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTutorial } from "@/contexts/TutorialContext";
import TrialPillFlight from "./TrialPillFlight";
import { dockTrialPill, getTrialDockRect, useTrialDocked } from "./trialDock";

/**
 * Floating top-centre pill: how many days of the trial are left, and one way to
 * end the countdown.
 *
 * ⚠️ TRIAL USERS ONLY. Subscribers get `onTrial: false` and see nothing — a
 * paying customer meeting a countdown is alarming and wrong.
 *
 * ⚠️ IT STAYS ONCE THE TRIAL IS OVER, AND THAT IS A FIX RATHER THAN AN
 * AFTERTHOUGHT. It first hid on expiry, on the reasoning that the paywall was
 * already saying so. But the paywall is a modal and modals close — dismiss it and
 * the only remaining route to a plan was buried in settings. Expired is exactly
 * when a permanent, visible way back matters most, so the pill switches to
 * "Free trial ended" and reopens the modal on click.
 *
 * ⚠️ IT GETS LOUDER, NOT BIGGER. Plum fill on the last two days and after expiry;
 * a quiet outline before that. The owner asked for "non-subtle", and the honest
 * reading is non-subtle WHEN IT MATTERS — a pill shouting on day one, every page,
 * for a week is the thing people learn to stop seeing.
 *
 * ⚠️ IT OWNS top-3 AND AdminViewBar WAS MOVED DOWN TO MAKE ROOM. Both are fixed
 * to the same corner at z-50 and an admin impersonating a trial account would see
 * both. The customer-facing pill gets the prime slot; the internal tool yields.
 *
 * ⚠️ DISMISSAL IS PLAIN STATE, NOT localStorage OR sessionStorage, ON PURPOSE.
 * The ask was "gone when I close it, back when I come back". Persisting the flag
 * would answer a different question — dismiss once, never see it again — and the
 * countdown's whole job is to be seen once per visit. Because this pill lives in
 * the (platform) layout, that means: closed for the rest of this visit, including
 * across in-app navigation, and back on the next page load.
 *
 * ⚠️ THE X DOES NOT DELETE THE COUNTDOWN, IT MOVES IT. Closing flies the pill into
 * the rail, where TrialRailRow keeps it as one quiet row above the notifications
 * divider — so "I have read this" stops costing the user the only place the days
 * are counted. The animation is the whole point: without it the pill vanishes and
 * an unrelated row appears in a column the eye is not on, and nobody connects the
 * two. Motion here is evidence of what happened, not decoration.
 *
 * ⚠️ THE EXPIRED PILL HAS NO X, AND THAT IS THE SAME FIX AS ABOVE. Once the trial
 * is over this is the only permanent route to a plan — the paywall is a modal and
 * modals close. A dismissible "Free trial ended" puts the user right back in the
 * hole the comment above describes: nothing on screen, and the way to pay buried
 * in settings. The X is for the countdown, which is a reminder; not for the ended
 * state, which is the door.
 */
export default function TrialCountdownPill() {
  const { onTrial, expired, daysLeft } = useTrialStatus();
  const { openPanel } = useWorkspace();
  /**
   * ⚠️ THE COUNTDOWN STANDS DOWN FOR THE WELCOME TUTORIAL. TutorialTitlePill
   * takes this exact slot (both are fixed top-centre at z-50), and a deadline is
   * the wrong first thing to say to someone who has not been let into the
   * product yet — the clock does not start mattering until they can spend
   * against it. It comes back on its own the moment the tutorial ends, with the
   * same number of days on it.
   */
  const { active: tutorialActive } = useTutorial();
  const docked = useTrialDocked();
  const reduceMotion = useReducedMotion();
  const [flight, setFlight] = useState(null);
  const pillRef = useRef(null);

  const urgent = expired || daysLeft <= 2;
  const label = expired
    ? "Free trial ended"
    : daysLeft === 1
      ? "1 day left"
      : `${daysLeft} days left`;

  // The rail row is the destination. If it is not on screen to be measured —
  // or the user has asked for less motion — the countdown still has to end up
  // there, so skip the trip rather than the move.
  const dismiss = () => {
    const from = pillRef.current?.getBoundingClientRect();
    const to = getTrialDockRect();
    if (reduceMotion || !from || !to) return dockTrialPill();
    setFlight({ from, to });
  };

  const land = () => {
    setFlight(null);
    dockTrialPill();
  };

  // Ahead of the flight/dock branches below so a pill mid-animation when the
  // tutorial mounts does not leave a ghost stranded over the title.
  if (tutorialActive) return null;
  if (!onTrial || daysLeft == null) return null;
  // Mid-flight the pill is already gone and the ghost is carrying it; once it
  // lands the rail row has the countdown. Expiry overrides both — see above.
  if (!expired && (flight || docked)) {
    return flight ? (
      <TrialPillFlight {...flight} label={label} urgent={urgent} onLand={land} />
    ) : null;
  }

  // Expired reopens the paywall it was dismissed from; still-running goes to
  // billing, because a modal headed "your trial has ended" would be a lie on day
  // three.
  const act = () =>
    expired
      ? window.dispatchEvent(new CustomEvent("blot:trial-over", { detail: { plan: "free" } }))
      : openPanel("settings", { tab: "billing" });

  return (
    <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2">
      <div
        ref={pillRef}
        className={`flex items-center gap-2.5 rounded-full px-4 py-1.5 text-sm shadow-lg ring-1 backdrop-blur ${
          urgent
            ? "bg-plum text-on-plum ring-plum/40"
            : "bg-raised/95 text-ink ring-ink/10"
        }`}
      >
        <span className="font-medium">
          {label}
          {expired ? null : (
            <span className={urgent ? "opacity-80" : "text-slate"}> in your free trial</span>
          )}
        </span>
        <button
          type="button"
          onClick={act}
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity duration-200 hover:opacity-80 ${
            urgent ? "bg-on-plum/15" : "bg-plum text-on-plum"
          }`}
        >
          Pick a plan
        </button>
        {!expired && (
          <button
            type="button"
            onClick={dismiss}
            aria-label="Move the countdown to the sidebar"
            className={`-mr-1.5 rounded-full p-0.5 transition-opacity duration-200 hover:opacity-100 ${
              urgent ? "text-on-plum opacity-70" : "text-slate opacity-80"
            }`}
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
