"use client";

/**
 * What the Research panel shows while it restores a conversation's saved ads.
 *
 * Mirrors CompetitorAdCard's shape (square creative, brand line, two copy lines)
 * at the same container breakpoints, so the real cards land in place instead of
 * shoving the layout around when the fetch returns. Flat pulse, no shimmer —
 * same convention as MediaSkeleton.
 *
 * Eight cards is roughly two rows at the panel's usual width: enough to read as
 * "ads are coming", short of pretending we know how many there are.
 */
export default function ResearchSkeleton({ count = 8 }) {
  return (
    <div
      role="status"
      aria-label="Loading competitor ads"
      className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3"
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="bg-paper border border-slate/15 rounded-lg overflow-hidden animate-pulse"
        >
          <div className="aspect-square w-full bg-slate/15" />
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
