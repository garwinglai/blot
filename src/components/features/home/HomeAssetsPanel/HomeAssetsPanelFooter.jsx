"use client";

import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";

export default function HomeAssetsPanelFooter() {
  return (
    <div className="shrink-0 select-none">
      <div className="py-2 flex items-center justify-center gap-1.5 text-xs text-slate/50">
        <ArrowUpTrayIcon className="w-3.5 h-3.5" />
        <span>Drag files here to upload</span>
      </div>
    </div>
  );
}
