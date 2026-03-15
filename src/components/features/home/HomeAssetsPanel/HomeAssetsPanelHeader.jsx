"use client";

import { XMarkIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";

export default function HomeAssetsPanelHeader({ logoUrl, showCloseButton, onClose, isCollapsed, onToggleCollapse }) {
  if (isCollapsed) {
    return (
      <div className="px-2 py-2 border-b border-slate/20 shrink-0 flex items-center justify-between">
        {logoUrl && (
          <img src={logoUrl} alt="" className="w-5 h-5 object-contain shrink-0" />
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-slate hover:text-ink hover:bg-slate/10"
          aria-label="Expand assets"
        >
          <ChevronRightIcon className="w-4 h-4" />
        </button>
      </div>
    );
  }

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
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-slate hover:text-ink hover:bg-slate/10"
          aria-label="Collapse assets"
        >
          <ChevronLeftIcon className="w-4 h-4" />
        </button>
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
    </div>
  );
}
