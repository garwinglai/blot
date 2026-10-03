"use client";

import { useEffect, useState } from "react";

/**
 * Seconds since `startedAt` (the build's own start, from phase_state), ticking once a second.
 * Without a start it counts from when the panel mounted, so a build that predates the stamp
 * still shows a clock rather than nothing.
 */
export default function useElapsedSeconds(startedAt) {
  const [mountedAt] = useState(() => Date.now());
  const parsed = Date.parse(startedAt || "");
  const from = Number.isFinite(parsed) ? Math.min(parsed, Date.now()) : mountedAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, Math.floor((now - from) / 1000));
}
