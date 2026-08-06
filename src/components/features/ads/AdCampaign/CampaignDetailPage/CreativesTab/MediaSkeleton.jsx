"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";

/**
 * "An image is on its way" placeholder for ad media that hasn't resolved yet.
 *
 * The asset rows come from their own SWR fetch (`useAssets`), separate from the
 * plan that carries the ad's `asset_id`. On first paint the id is known but the
 * lookup is still empty, so every surface that resolves id → url has a beat
 * where it has nothing to draw. Without this the thumbnail and the placement
 * preview both fall through to their "no asset" empty states, which reads as
 * "this ad has no image" rather than "hold on".
 *
 * Deliberately flat: a pulsing fill and a dim photo mark, matching the skeleton
 * already used while the media itself paints (ThumbImage). No shimmer sweep.
 *
 * `aspectRatio` reserves the box's shape so nothing reflows when the real media
 * lands. Omit it to fill the parent instead.
 */
export default function MediaSkeleton({ aspectRatio = null, showIcon = true, className = "" }) {
  return (
    <div
      role="status"
      aria-label="Loading image"
      className={`relative animate-pulse bg-slate/15 ${aspectRatio ? "w-full" : "w-full h-full"} ${className}`}
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      {showIcon && (
        <div className="absolute inset-0 flex items-center justify-center">
          <PhotoIcon className="w-7 h-7 text-slate/30" />
        </div>
      )}
    </div>
  );
}
