"use client";

/**
 * One bar for the whole build. The "N of M ready" line above it carries the count.
 *
 * An indeterminate sweep rather than a percentage: the build makes several ads at once and
 * they land in any order, so a filling bar would claim a pace nobody measured. The sweep is
 * motion for work that is really running (see the motion policy), and it stops when every ad
 * has landed or the owner stops the build.
 */
export default function GeneratingProgressBar({ ads = [], stopping = false, className = "" }) {
  if (!ads.length) return null;
  const allDone = ads.every((ad) => ad.done);
  return (
    <div className={`relative h-1.5 overflow-hidden rounded-full bg-plum/15 ${className}`} aria-hidden="true">
      {allDone ? (
        <span className="absolute inset-0 rounded-full bg-plum" />
      ) : !stopping && (
        <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-plum/45 animate-progress-indeterminate" />
      )}
    </div>
  );
}
