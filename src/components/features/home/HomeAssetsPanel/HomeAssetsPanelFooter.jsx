"use client";

import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";

export default function HomeAssetsPanelFooter({ onEditProducts }) {
  return (
    <div className="shrink-0 select-none">
      <div className="py-2 flex items-center justify-center gap-1.5 text-xs text-slate/50">
        <ArrowUpTrayIcon className="w-3.5 h-3.5" />
        <span>Drag files here to upload</span>
      </div>
      {onEditProducts && (
        <div className="px-3 pb-3 pt-2 flex justify-end border-t border-slate/10">
          <button
            type="button"
            onClick={onEditProducts}
            className="px-3 py-1.5 rounded-lg bg-ink text-paper text-[11px] font-medium hover:bg-ink/90 transition-colors"
          >
            Manage Products
          </button>
        </div>
      )}
    </div>
  );
}
