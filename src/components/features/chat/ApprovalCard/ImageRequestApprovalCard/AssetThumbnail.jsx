"use client";

import { useState } from "react";

export default function AssetThumbnail({ url, role }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-16 h-16 rounded border border-ink/20 bg-slate/10 flex items-center justify-center flex-shrink-0">
        <span className="text-xs text-slate">?</span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={role || ""}
      className="w-16 h-16 rounded object-cover border border-ink/15 flex-shrink-0"
      onError={() => setFailed(true)}
    />
  );
}
