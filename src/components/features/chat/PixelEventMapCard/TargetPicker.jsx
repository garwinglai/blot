"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { TARGET_GROUPS } from "./eventTargets";

/**
 * What one event means, grouped the way Meta groups objectives so the choice teaches
 * the funnel while it is being made.
 *
 * The info line sits under each option, not behind a hover tooltip. The word "after" in
 * that copy is what people need, and they would not go looking for it.
 */
export default function TargetPicker({ value, onPick }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      {TARGET_GROUPS.map((group) => (
        <div key={group.title} className="mb-3 last:mb-0">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate">{group.title}</p>
          <div className="space-y-1">
            {group.options.map((opt) => {
              const selected = value === opt.event;
              return (
                <button
                  key={opt.event}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onPick(opt.event)}
                  className={`w-full cursor-pointer rounded-md border px-2.5 py-2 text-left transition-colors ${
                    selected ? "border-plum bg-plum/5" : "border-ink/10 hover:border-ink/25"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {selected && <CheckIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-plum" />}
                    <span className="text-[13px] font-medium text-ink">{opt.label}</span>
                  </span>
                  {opt.info && <span className="mt-0.5 block text-[11px] leading-snug text-slate">{opt.info}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
