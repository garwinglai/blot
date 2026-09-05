"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useTrialStatus } from "@/hooks/billing/useTrialStatus";
import { useWorkspace } from "@/contexts/WorkspaceContext";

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
  const [dismissed, setDismissed] = useState(false);

  if (!onTrial || daysLeft == null) return null;
  if (dismissed && !expired) return null;

  const urgent = expired || daysLeft <= 2;
  const label = expired
    ? "Free trial ended"
    : daysLeft === 1
      ? "1 day left"
      : `${daysLeft} days left`;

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
            onClick={() => setDismissed(true)}
            aria-label="Hide until next visit"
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
