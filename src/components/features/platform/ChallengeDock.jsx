"use client";

import { useEffect, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { ChallengeWidget } from "@/components/features/landing-v2/Challenge";
import { isSnoozeElapsed, recordDismissal } from "./challengeSnooze";

/**
 * The money-back offer inside the app, bottom right.
 *
 * Shown only to accounts that have never subscribed. Eligibility is decided
 * server-side (see lib/billing/challengeEligibility) — a lapsed subscriber is
 * back on plan "free" and would otherwise be re-offered a first term they've
 * already had.
 *
 * Closable, because unlike the landing page this sits over work the user came
 * here to do. Closing it buys six quiet hours (challengeSnooze); the offer ends
 * for good when the account's own 3-day window closes, which the server decides.
 * The billing page keeps its own entry point either way, so closing this hides
 * the offer without burying it.
 */
export default function ChallengeDock() {
  const { openPanel } = useWorkspace();
  const [eligible, setEligible] = useState(false);
  const [expiresAt, setExpiresAt] = useState(null);
  const [dismissed, setDismissed] = useState(true); // assume hidden until both answers are in

  useEffect(() => {
    // Checked before the request so a snoozed user costs nothing to skip.
    if (!isSnoozeElapsed()) return;
    let live = true;
    fetch("/api/billing/challenge")
      .then((res) => (res.ok ? res.json() : { eligible: false }))
      .then((data) => {
        if (!live) return;
        setEligible(!!data.eligible);
        setExpiresAt(data.expiresAt || null);
        setDismissed(false);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!eligible || dismissed) return null;

  return (
    <ChallengeWidget
      waitForConsent={false}
      expiresAt={expiresAt}
      onOpenPlans={() => openPanel("settings", { tab: "billing" })}
      onDismiss={() => {
        recordDismissal();
        setDismissed(true);
      }}
    />
  );
}
