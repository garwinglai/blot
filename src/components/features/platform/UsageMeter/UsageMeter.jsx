"use client";

import { useEffect, useRef, useState } from "react";
import { useClickOutside } from "@/hooks";
import DockButton from "../Dock/DockButton";
import GaugeIcon from "./GaugeIcon";
import UsagePopover from "./UsagePopover";
import ChallengeRequirements from "./ChallengeRequirements";

// Set once the user has actually looked at the Challenge tab. Until then the
// button pulses, because a tracker nobody knows about is worth nothing.
const SEEN_KEY = "blot-challenge-tracker-seen";

// A SECOND key, so the end of the term gets its own one-time pulse. Sharing the
// key above would mean anyone who opened the tracker once during their three
// months is never nudged again — including on the day the refund becomes
// claimable, which the terms say they have to ask for or lose.
const SEEN_ENDED_KEY = "blot-challenge-claim-seen";

/**
 * Bottom-left dock button: credit usage, and money-back challenge progress.
 *
 * BOTH tabs always render. The Challenge tab explains itself to someone who
 * hasn't joined, which is the whole point of it being findable before you're in
 * — hiding it meant the only people who could see the tracker were the ones who
 * already knew it existed.
 *
 * The PULSE is the part that's conditional: it fires only once someone is
 * actually enrolled, and stops the first time they open the tab. Enrollment is
 * derived server-side from the subscription, so joining through onboarding or
 * through billing both light it up with nothing wired at either end.
 */
export default function UsageMeter() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("usage");
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [seen, setSeen] = useState(true); // assume seen until we know otherwise, so it can't flash
  // Owned HERE, not inside the popover. The modal portals to body, so a click
  // inside it counts as outside the dock and closes the popover — which would
  // take the modal down with it if the popover rendered it.
  const [showRequirements, setShowRequirements] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setOpen(false));

  // Enrollment is checked on mount, not on open — the pulse is the only way
  // someone discovers the tracker, so it can't wait for a click it's meant to
  // cause. One cheap request; the heavier usage call still waits for the open.
  useEffect(() => {
    let live = true;
    fetch("/api/challenge/progress")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!live || !data) return;
        setProgress(data);
        // Pending and ended both count as in it. Someone who just subscribed
        // hasn't launched yet and needs to learn that launching starts the
        // clock; someone whose term just closed needs to be told to claim.
        if (data.enrolled || data.pending || data.ended) {
          setSeen(!!localStorage.getItem(data.ended ? SEEN_ENDED_KEY : SEEN_KEY));
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // Fetched on open, and re-fetched on every open so the bars are current after
  // a generation. Costs nothing on page load, when nobody is looking at it.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetch("/api/billing/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Refresh progress each time the tab is opened, so a day of spend that landed
  // since mount shows up.
  useEffect(() => {
    if (!open || tab !== "challenge") return;
    let cancelled = false;
    setProgressLoading(true);
    // estimate=1 lets the server research a close rate if it has none cached.
    // The mount fetch above deliberately doesn't, so a page load never triggers
    // a paid web-search call.
    fetch("/api/challenge/progress?estimate=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setProgress(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setProgressLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  /**
   * ⚠️ HARD FALSE WHILE THE CHALLENGE IS RETIRED. This drove three things that
   * announced the challenge without being asked: a pinging ring on the dock
   * button, the button relabelling itself "Your challenge", and the popover
   * opening onto a tab that no longer exists. Removing the dock and the tab
   * while leaving these would have left the app advertising a feature with
   * nowhere left to go.
   *
   * What it used to be, and what to restore:
   *   const enrolled = !!(progress?.enrolled || progress?.pending || progress?.ended);
   *   const pulsing = enrolled && !seen && !open;
   */
  const pulsing = false;

  const openTab = (next) => {
    setTab(next);
    if (next === "challenge" && !seen) {
      localStorage.setItem(progress?.ended ? SEEN_ENDED_KEY : SEEN_KEY, "1");
      setSeen(true);
    }
  };

  // ⚠️ NO LONGER JUMPS TO THE CHALLENGE TAB. It used to open there for a newly
  // enrolled user, and that tab is gone — see UsagePopover. Restoring the
  // challenge means restoring this line with it.
  const toggle = () => setOpen((wasOpen) => !wasOpen);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>
      {pulsing ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-ping rounded-md bg-plum/40 motion-reduce:animate-none"
        />
      ) : null}

      <DockButton
        label={pulsing ? "Your challenge" : "Usage"}
        onClick={toggle}
        aria-expanded={open}
      >
        <GaugeIcon />
      </DockButton>

      {open && (
        <UsagePopover
          status={status}
          loading={loading && !status}
          onClose={() => setOpen(false)}
          tab={tab}
          onTabChange={openTab}
          progress={progress}
          progressLoading={progressLoading && !progress}
          onShowRequirements={() => setShowRequirements(true)}
        />
      )}

      <ChallengeRequirements
        isOpen={showRequirements}
        onClose={() => setShowRequirements(false)}
      />
    </div>
  );
}
