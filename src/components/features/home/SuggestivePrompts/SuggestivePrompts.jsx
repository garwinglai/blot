"use client";

import {
  SparklesIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import { SUGGESTIVE_PROMPTS } from "./promptsConfig";

const ICONS = {
  SparklesIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PhotoIcon,
};

export default function SuggestivePrompts({ onSelectPrompt, className = "" }) {
  return (
    <div className={`flex justify-end ${className}`}>
      <div className="flex flex-col items-end gap-1.5">
        {SUGGESTIVE_PROMPTS.map(({ text, icon, suffix }) => {
          const Icon = ICONS[icon];
          return (
            <button
              key={text}
              onClick={() => onSelectPrompt(text + (suffix || ""))}
              className="group flex items-center gap-2 text-right text-[13px] text-slate/70 hover:text-slate/90 transition-colors shrink-0"
            >
              <span>{text}</span>
              {Icon && (
                <Icon className="w-3.5 h-3.5 shrink-0 opacity-70 group-hover:opacity-90 transition-opacity" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
