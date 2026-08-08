"use client";

import { useEffect, useState } from "react";

const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * How long is left, at the coarsest unit that still moves.
 *
 * "2d 14h" while there's a while to go, "14h 32m" inside the last day, "32m"
 * inside the last hour. A day-level countdown that reads the same for 24 hours
 * is the static "1 day left" problem again with extra steps.
 */
export function formatRemaining(ms) {
  if (ms <= 0) return null;
  if (ms >= DAY) return `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / HOUR)}h`;
  if (ms >= HOUR) return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MIN)}m`;
  return `${Math.max(1, Math.floor(ms / MIN))}m`;
}

/**
 * Live countdown to this account's own offer deadline. Renders nothing once the
 * time is up rather than showing "0m", so a stale tab can't display an offer
 * that has closed — the server stops sending an expiry at that point anyway.
 *
 * Ticks each minute. Nothing here is worth a per-second re-render.
 */
export default function ChallengeCountdown({ expiresAt, className = "" }) {
  const [remaining, setRemaining] = useState(() =>
    expiresAt ? new Date(expiresAt).getTime() - Date.now() : 0
  );

  useEffect(() => {
    if (!expiresAt) return;
    const end = new Date(expiresAt).getTime();
    const tick = () => setRemaining(end - Date.now());
    tick();
    const id = setInterval(tick, MIN);
    return () => clearInterval(id);
  }, [expiresAt]);

  const label = formatRemaining(remaining);
  if (!label) return null;

  return <span className={className}>{label} left</span>;
}
