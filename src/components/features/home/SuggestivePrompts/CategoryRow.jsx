"use client";

import {
  PencilSquareIcon,
  AcademicCapIcon,
  MegaphoneIcon,
  PhotoIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import { PROMPT_CATEGORIES } from "./promptsConfig";

const ICON_MAP = {
  PencilSquareIcon,
  AcademicCapIcon,
  MegaphoneIcon,
  PhotoIcon,
  SparklesIcon,
};

const DEFAULT_BUTTON_CLASS =
  "flex items-center gap-2 px-3 py-1.5 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all";
const COMPACT_BUTTON_CLASS =
  "flex items-center justify-center w-8 h-8 shrink-0 text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all";

export default function CategoryRow({ selectedId, onSelect, className = "", buttonClass, compact }) {
  const baseClass = compact ? COMPACT_BUTTON_CLASS : (buttonClass || DEFAULT_BUTTON_CLASS);
  return (
    <div className={`flex items-center gap-1 shrink-0 ${className}`}>
      {PROMPT_CATEGORIES.map((cat) => {
        const Icon = ICON_MAP[cat.icon] || SparklesIcon;
        const isSelected = selectedId === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelect(isSelected ? null : cat.id)}
            title={cat.label}
            className={`${baseClass} relative overflow-visible ${
              isSelected ? "border-plum/50 bg-plum/10" : ""
            }`}
            aria-label={`${cat.label} suggestions`}
            aria-pressed={isSelected}
          >
            {isSelected ? (
              <span className="nav-glow-text transition-none flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 shrink-0 [stroke:var(--color-plum)]" />
                {!compact && cat.label}
              </span>
            ) : (
              <>
                <Icon className="w-3.5 h-3.5" />
                {!compact && cat.label}
              </>
            )}
            {isSelected && <div className="absolute -bottom-0.5 left-1 right-1 h-0.5 nav-glow-bar rounded-full" />}
          </button>
        );
      })}
    </div>
  );
}
