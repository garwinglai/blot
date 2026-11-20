"use client";

import { useEffect, useState } from "react";
import { relativeTime } from "@/lib/utils/dateFormat";

/**
 * "Updated 3 min ago" beside the date range. The words are the control: a click
 * asks Meta again for every level at once.
 *
 * Why it exists: numbers on this page and in Ads Manager are read at different
 * moments, and in a launch's first hours they move every few minutes. Saying
 * when ours were read lets the owner tell "out of date" from "wrong".
 *
 * `fetchedAt` is the oldest of the campaign, ad set and ad reads, so the label
 * never claims more freshness than the stalest number on screen.
 */
const TICK_MS = 30_000;

export default function UpdatedStamp({ fetchedAt, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  // A fresh read restarts the clock, so the label never trails the data.
  useEffect(() => setNow(Date.now()), [fetchedAt]);

  if (!fetchedAt) return null;

  async function refresh() {
    if (busy || !onRefresh) return;
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={refresh}
      disabled={busy}
      title="Get the latest numbers from Meta"
      className="text-xs text-slate hover:text-ink transition-colors whitespace-nowrap disabled:cursor-default disabled:hover:text-slate"
    >
      {busy ? "Updating…" : `Updated ${relativeTime(fetchedAt, now)}`}
    </button>
  );
}
