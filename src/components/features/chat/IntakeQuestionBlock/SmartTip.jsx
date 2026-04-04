"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";

/**
 * Smart tip shown when a user overrides Blot's recommendation.
 * Shows the specific consequence, not a generic warning.
 */
export default function SmartTip({ message, onRevert, revertLabel }) {
  if (!message) return null;

  return (
    <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200/50">
      <ExclamationTriangleIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-[12px] text-amber-800 leading-snug">{message}</p>
        {onRevert && (
          <button
            type="button"
            onClick={onRevert}
            className="mt-1 text-[11px] font-medium text-amber-700 hover:text-amber-900 transition-colors"
          >
            {revertLabel || "Use Blot's recommendation"}
          </button>
        )}
      </div>
    </div>
  );
}
