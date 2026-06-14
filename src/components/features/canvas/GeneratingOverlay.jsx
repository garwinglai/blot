"use client";

import { useState, useEffect } from "react";
import { LoadingSpinner } from "@/components/ui";

/**
 * Loading overlay shown while a new image generates. Owns an elapsed-seconds
 * timer that starts on mount — and since the overlay only renders while editing,
 * each generation mounts a fresh copy and the count resets on its own. No fake
 * progress bar: the model reports no real progress, so we show honest elapsed
 * time instead of guessing a percentage.
 */
export default function GeneratingOverlay() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-paper/80 backdrop-blur-sm">
      <LoadingSpinner size="md" />
      <span className="text-sm font-medium text-ink">Generating new image…</span>
      <span className="text-[12px] tabular-nums text-slate/60">{seconds}s elapsed</span>
    </div>
  );
}
