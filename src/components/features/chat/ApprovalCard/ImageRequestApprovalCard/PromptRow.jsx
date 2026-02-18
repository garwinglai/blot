"use client";

import { ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/outline";

export default function PromptRow({ value, expanded, onToggle }) {
  const text = value || "—";
  const isLong = String(text).length > 60;

  return (
    <div className="flex items-start gap-2 min-w-0">
      <span className="text-ink/80 font-medium text-[11px] flex-shrink-0 w-12">Prompt</span>
      <span className={`flex-1 min-w-0 text-ink text-xs ${expanded ? "whitespace-pre-wrap break-words" : "truncate"}`}>
        {text}
      </span>
      {isLong && (
        <button
          type="button"
          onClick={onToggle}
          className="flex-shrink-0 p-0.5 rounded text-ink/60 hover:text-ink hover:bg-ink/10 transition-colors"
          aria-label={expanded ? "Collapse prompt" : "Expand prompt"}
        >
          {expanded ? <ChevronUpIcon className="w-3 h-3" /> : <ChevronDownIcon className="w-3 h-3" />}
        </button>
      )}
    </div>
  );
}
