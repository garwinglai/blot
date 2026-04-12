"use client";

import { CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";

export default function StartIntakeConfirm({ onConfirm, onDecline, disabled }) {
  return (
    <div className="mt-4 flex items-center gap-2">
      <button
        type="button"
        onClick={onConfirm}
        disabled={disabled}
        className={`
          inline-flex items-center gap-1.5 rounded-lg border border-slate/10
          px-4 py-2.5 text-sm font-medium transition-colors duration-150
          ${disabled
            ? "cursor-not-allowed opacity-50 text-slate"
            : "text-ink hover:bg-slate/5 active:bg-slate/10"}
        `}
      >
        <CheckIcon className="w-4 h-4" />
        Yes, let's plan
      </button>
      <button
        type="button"
        onClick={onDecline}
        disabled={disabled}
        className={`
          inline-flex items-center gap-1.5 rounded-lg border border-slate/10
          px-3 py-2.5 text-sm transition-colors duration-150
          ${disabled
            ? "cursor-not-allowed opacity-50 text-slate"
            : "text-slate/60 hover:bg-slate/5 active:bg-slate/10"}
        `}
      >
        Not yet
      </button>
    </div>
  );
}
