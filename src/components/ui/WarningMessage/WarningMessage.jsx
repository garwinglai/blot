"use client";

import { XMarkIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";

/**
 * Consistent warning message display component
 * Used for non-critical issues that don't block the user
 * @param {string} message - Warning message to display
 * @param {function} onDismiss - Optional callback to dismiss the warning
 * @param {string} className - Additional classes
 */
export default function WarningMessage({ message, onDismiss, className = "" }) {
  if (!message) return null;

  return (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg ${className}`}
    >
      <div className="flex items-center gap-2">
        <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <p className="text-sm text-amber-800">{message}</p>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="p-1 hover:bg-amber-100 rounded transition-colors"
          aria-label="Dismiss warning"
        >
          <XMarkIcon className="w-4 h-4 text-amber-600" />
        </button>
      )}
    </div>
  );
}
