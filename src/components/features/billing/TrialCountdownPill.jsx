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
 * Trial users only. Subscribers get `onTrial: false` and see nothing.
 *
 * ⚠️ After expiry it stays as "Free trial ended", has no X, and reopens the
 * paywall on click. The paywall is a closable modal, so this pill is the
 * permanent route to a plan.
 *
 * Plum fill on the last two days and after expiry, a quiet outline before that.
 * A pill that is loud all week is one people learn to stop seeing.
 *
 * It owns top-3 at z-50. AdminViewBar sits at top-16 so an admin impersonating a
 * trial account sees both.
 *
 * Dismissal is in-memory on purpose: closed for the rest of this visit, back on
 * the next page load. Persisting it would hide the countdown for good.
 *
 * Closing flies the pill into the rail, where TrialRailRow keeps the count. The
 * flight shows the user where the countdown went.
 */
export default function TrialCountdownPill() {
  const { onTrial, expired, daysLeft } = useTrialStatus();
  const { openPanel } = useWorkspace();
  // Hidden during the welcome tutorial. TutorialTitlePill takes this exact slot
  // (both fixed top-centre at z-50). It returns when the tutorial ends.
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
