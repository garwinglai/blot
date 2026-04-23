"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

export default function StartIntakeConfirm({ onConfirm, onDecline, disabled }) {
  return (
    <div className="mt-4">
      <div className="rounded-xl border border-slate/10 bg-slate/[0.02] p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate/60">
          Here's the plan
        </p>
        <ol className="mt-2 space-y-1.5 text-sm text-ink">
          <li className="flex gap-2">
            <span className="text-slate/50">1.</span>
            <span>Generate your campaign strategy</span>
          </li>
          <li className="flex gap-2">
            <span className="text-slate/50">2.</span>
            <span>Create your hooks and creatives</span>
          </li>
        </ol>
      </div>
      <div className="mt-3 flex items-center gap-2">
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
          Never mind
        </button>
      </div>
    </div>
  );
}
