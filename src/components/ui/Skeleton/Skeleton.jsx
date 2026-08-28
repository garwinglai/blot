"use client";

/**
 * The one shape a panel draws while its data is in flight.
 *
 * ⚠️ THE CHROME NEVER WAITS. Each panel had grown its own answer to "what shows
 * while this loads" — a centred spinner here, "Loading products..." there, a
 * search box that vanished and came back somewhere else — and the panels then
 * disagreed about how much of themselves to hide. A panel's name, its tabs, its
 * search box and its buttons are known on the first frame and have nothing to
 * wait for, so they paint immediately; only the rows underneath stand in.
 *
 * Flat pulse, no shimmer sweep — same convention as MediaSkeleton and
 * ResearchSkeleton, which is what these were factored out of.
 */

export function SkeletonBar({ className = "" }) {
  return <div className={`bg-slate/15 rounded animate-pulse ${className}`} />;
}

export function SkeletonBlock({ className = "" }) {
  return <div className={`bg-slate/10 rounded-md animate-pulse ${className}`} />;
}

// Cycled rather than random so a re-render never reshuffles the widths, and so
// a column of rows reads as a list instead of a barcode.
const LINE_WIDTHS = ["w-2/3", "w-5/12", "w-7/12", "w-1/2", "w-3/5", "w-5/12"];

/**
 * Rows in a list or table: a thumbnail, a name, a second line.
 *
 * `label` is what a screen reader hears — the part the old "Loading drafts..."
 * spinners did carry, and that a bare pulsing block would otherwise drop.
 */
export function SkeletonRows({ rows = 6, label = "Loading", thumb = true, className = "" }) {
  return (
    <div role="status" aria-label={label} className={className}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-1 py-3 border-b border-slate/10 last:border-0">
          {thumb && <SkeletonBlock className="h-9 w-9 shrink-0 rounded-lg" />}
          <div className="flex-1 min-w-0 space-y-2">
            <SkeletonBar className={`h-3.5 ${LINE_WIDTHS[i % LINE_WIDTHS.length]}`} />
            <SkeletonBar className="h-2.5 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * A grid of square-ish cards — assets, creatives, anything thumbnail-led.
 * Takes the caller's own column classes so the placeholders land on the same
 * grid the real cards will use and nothing shifts when they arrive.
 */
export function SkeletonCards({ count = 8, label = "Loading", gridClassName = "" }) {
  return (
    <div role="status" aria-label={label} className={`grid gap-3 ${gridClassName}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border border-slate/15 overflow-hidden">
          <SkeletonBlock className="aspect-square w-full rounded-none" />
          <div className="p-2 space-y-1.5">
            <SkeletonBar className="h-3 w-3/4" />
            <SkeletonBar className="h-2.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
