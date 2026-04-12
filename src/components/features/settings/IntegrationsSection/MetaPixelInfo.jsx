"use client";

import PixelStatusBadge from "./PixelStatusBadge";

export default function MetaPixelInfo({ metadata, onSelectPixel }) {
  if (!metadata) return null;

  const { pixel_id, pixel_name, pixel_status, pixel_shared } = metadata;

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

  // No pixel selected — show connect option
  return (
    <div className="flex items-center gap-2 mt-1">
      <PixelStatusBadge status={pixel_status || "missing"} />
      <button onClick={onSelectPixel} className="text-xs text-plum hover:underline">Connect Pixel</button>
    </div>
  );
}
