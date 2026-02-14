"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";

export default function HomeAssetsPanelHeader({ logoUrl, showCloseButton, onClose }) {
  return (
    <div className="px-3 py-2 border-b border-slate/20 shrink-0 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        {logoUrl && (
          <img src={logoUrl} alt="" className="w-6 h-6 object-contain shrink-0" />
        )}
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate truncate">
          Assets
        </h3>
      </div>
      {showCloseButton && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate hover:text-ink hover:bg-slate/10"
          aria-label="Close"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
