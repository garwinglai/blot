"use client";

/**
 * What the Research panel shows while it restores a conversation's saved ads.
 *
 * Mirrors CompetitorAdCard's shape (creative, brand line, two copy lines) at the
 * same container breakpoints, so the real cards land in place instead of shoving
 * the layout around when the fetch returns. Flat pulse, no shimmer — same
 * convention as MediaSkeleton.
 *
 * ⚠️ IT IS A COLUMN WALL OF MIXED SHAPES, BECAUSE THE GRID IT STANDS IN FOR IS.
 * A neat grid of squares promised a layout the results no longer have, so the
 * moment they arrived the whole panel jumped — which is the one thing a skeleton
 * exists to prevent.
 *
 * ⚠️ THE SHAPES CYCLE, THEY ARE NOT RANDOM. Math.random() here renders one set on
 * the server and another on the client, which is a hydration mismatch: React
 * throws the server markup away and the panel flashes.
 *
 * Eight cards is roughly two screens at the panel's usual width: enough to read
 * as "ads are coming", short of pretending we know how many there are.
 */
const SHAPES = ["aspect-square", "aspect-[4/5]", "aspect-[4/5]", "aspect-video", "aspect-[9/16]"];

export default function ResearchSkeleton({ count = 8 }) {
  return (
    <div
      role="status"
      aria-label="Loading competitor ads"
      className="columns-1 @min-[360px]:columns-2 @min-[520px]:columns-3 @min-[860px]:columns-4 gap-3"
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="mb-3 break-inside-avoid bg-paper border border-slate/15 rounded-lg overflow-hidden animate-pulse"
        >
          <div className={`w-full bg-slate/15 ${SHAPES[i % SHAPES.length]}`} />
          <div className="flex flex-col gap-2 p-3">
            <div className="h-3.5 w-2/3 rounded bg-slate/15" />
            <div className="h-3 w-2/5 rounded bg-slate/10" />
            <div className="h-3 w-full rounded bg-slate/10" />
            <div className="h-3 w-4/5 rounded bg-slate/10" />
          </div>
        </div>
      ))}
    </div>
  );
}
