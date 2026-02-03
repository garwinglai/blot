"use client";

import { useState } from "react";

export default function AssetsHint() {
  const [showTooltip, setShowTooltip] = useState(false);
  return (
    <div
      className="relative flex items-center px-2 py-1 text-xs border border-paper/30 rounded"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <span className="text-grape">@</span>
      <span className="text-paper/60">adsets/ads/assets</span>
      {showTooltip && (
        <div className="absolute top-full left-0 mt-2 px-2 py-1 text-xs text-paper bg-ink border border-slate/30 rounded whitespace-nowrap z-50">
          Use @ to reference ad sets, ads, or assets
        </div>
      )}
    </div>
  );
}
