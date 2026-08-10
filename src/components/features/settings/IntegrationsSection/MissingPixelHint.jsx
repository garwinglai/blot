"use client";

import { useState } from "react";

const EVENTS_MANAGER = "https://business.facebook.com/events_manager";

/**
 * Meta only tells us which pixels are assigned to the connected ad account.
 * A pixel someone just made in Events Manager isn't assigned to anything yet,
 * so it won't be in the list and the user is left thinking Blot is broken.
 * This says why, and gives the two steps that fix it.
 */
export default function MissingPixelHint({ adAccountName, onRefresh, refreshing }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="text-left">
      <button
        onClick={() => setOpen((v) => !v)}
        className="text-[12px] text-plum hover:text-plum/80 transition-colors"
      >
        Don&apos;t see your pixel?
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-slate/15 bg-slate/[0.03] p-3 space-y-2">
          <p className="text-[12px] text-slate leading-snug">
            This list only shows pixels assigned to{" "}
            <span className="text-ink">{adAccountName || "the connected ad account"}</span>. A pixel
            you just created is owned by your business but not assigned to an ad account yet, so
            Meta hides it from us.
          </p>
          <ol className="text-[12px] text-slate leading-snug list-decimal pl-4 space-y-1">
            <li>
              In Events Manager, open the pixel, go to Settings, then Assign ad accounts.
            </li>
            <li>Add {adAccountName || "your ad account"}, then refresh here.</li>
          </ol>
          <div className="flex items-center gap-3 pt-0.5">
            <a
              href={EVENTS_MANAGER}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
            >
              Open Events Manager →
            </a>
            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={refreshing}
                className="text-[12px] text-slate/70 hover:text-ink transition-colors disabled:opacity-40"
              >
                {refreshing ? "Refreshing…" : "Refresh list"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
