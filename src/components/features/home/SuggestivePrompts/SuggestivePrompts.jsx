"use client";

import { SUGGESTIVE_PROMPTS } from "./promptsConfig";

export default function SuggestivePrompts({ onSelectPrompt, className = "" }) {
  return (
    <div
      className={`grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2 ${className}`}
    >
      {SUGGESTIVE_PROMPTS.map(({ text, description, suffix }) => (
        <button
          key={text}
          onClick={() => onSelectPrompt(text + (suffix || ""))}
          className="group flex flex-col gap-1 rounded-xl border border-slate/15 bg-paper/60 px-3 py-2.5 text-left backdrop-blur-md transition-colors hover:border-slate/30 hover:bg-paper/90"
        >
          <span className="text-[13px] font-medium leading-snug text-ink/80 group-hover:text-ink">
            {text}
          </span>
          <span className="text-[11px] leading-snug text-slate/60 group-hover:text-slate/80">
            {description}
          </span>
        </button>
      ))}
    </div>
  );
}
