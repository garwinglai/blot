"use client";

import PixelStatusBadge from "./PixelStatusBadge";

export default function MetaPixelInfo({ metadata, onSelectPixel }) {
  if (!metadata) return null;

  const { pixel_id, pixel_name, pixel_status, pixel_shared, needs_pixel_selection } = metadata;

  // Pixel connected — show name + status + change link
  if (pixel_id && pixel_status) {
    return (
      <div className="flex items-center gap-2 mt-1 flex-wrap">
        <PixelStatusBadge status={pixel_status} />
        <span className="text-xs text-slate truncate max-w-[120px]">{pixel_name}</span>
        {pixel_shared === false && (
          <button onClick={onSelectPixel} className="text-xs text-amber-500 hover:underline">Retry share</button>
        )}
        <button onClick={onSelectPixel} className="text-xs text-plum hover:underline ml-auto">Change</button>
      </div>
    );
  }

  // Multiple pixels found but not yet selected
  if (needs_pixel_selection) {
    return (
      <button onClick={onSelectPixel} className="mt-1 text-xs text-plum hover:underline">
        Select Pixel
      </button>
    );
  }

  // No pixel at all — show status badge with connect option
  if (pixel_status === "missing" || !pixel_status) {
    return (
      <div className="flex items-center gap-2 mt-1">
        <PixelStatusBadge status="missing" />
        <button onClick={onSelectPixel} className="text-xs text-plum hover:underline">Connect Pixel</button>
      </div>
    );
  }

  // Fallback: just show the badge
  return <PixelStatusBadge status={pixel_status} />;
}
