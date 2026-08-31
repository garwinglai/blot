"use client";

import { LockClosedIcon } from "@heroicons/react/24/outline";

/**
 * What Blot worked out about the buyer, before they have an account.
 *
 * ⚠️ THE LINE BETWEEN THIS AND THE REST OF THE BRAND KIT IS OBSERVED VERSUS
 * INFERRED. The name, the description, the colours, the voice and the audience
 * sentence are all restatements of what the site already says — the visitor
 * could read them off their own homepage, and showing them is what proves the
 * crawl happened. Nothing on a homepage lists what its buyers struggle with, so
 * these are Blot's own conclusions, and they are the feedstock every ad angle is
 * later built from. That is the work being bought.
 *
 * ⚠️ THE COUNTS ARE REAL AND THE BARS ARE NOT. Same rule as every other wall in
 * this flow: nothing here is a real sentence under a CSS blur, because a blurred
 * node still hands its text to devtools. leadStore.toPublicBrand removes them
 * server-side; this draws the shape and says how many there are, which is what
 * separates a wall from a bluff.
 */

// Ragged on purpose. Bars of equal width read as a loading skeleton, which
// promises the content is about to arrive on its own.
const SHAPES = ["82%", "66%", "74%", "58%"];

function Ghosts({ count }) {
  return (
    <ul className="mt-2.5 space-y-1.5" aria-hidden="true">
      {SHAPES.slice(0, Math.max(1, Math.min(count, SHAPES.length))).map((w, i) => (
        <li key={i} className="h-2.5 rounded bg-ink/10" style={{ width: w }} />
      ))}
    </ul>
  );
}

export default function LockedStruggles({ painCount = 0, useCount = 0, onUnlock }) {
  return (
    <div className="rounded-lg border border-silver/30 bg-raised p-4">
      <div className="flex items-start gap-2.5">
        <LockClosedIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
        <p className="text-[13px] leading-relaxed text-slate">
          Blot worked out what your buyers struggle with and what they actually use you for. Every
          ad angle it writes later starts here.
        </p>
      </div>

      <div className="mt-4 grid gap-5 @[26rem]:grid-cols-2">
        <div>
          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-ink">
            Pain points
            {painCount > 0 && <span className="ml-1.5 font-normal text-slate">{painCount}</span>}
          </h4>
          <Ghosts count={painCount || 3} />
        </div>
        <div>
          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-ink">
            Use cases
            {useCount > 0 && <span className="ml-1.5 font-normal text-slate">{useCount}</span>}
          </h4>
          <Ghosts count={useCount || 3} />
        </div>
      </div>

      <button
        type="button"
        onClick={onUnlock}
        className="mt-5 w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90"
      >
        Finish signing up to see them
      </button>
    </div>
  );
}
