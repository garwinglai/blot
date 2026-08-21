"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { TARGET_GROUPS } from "./eventTargets";

/**
 * Right column: what the selected event means, grouped the way Meta groups
 * objectives so the choice teaches the funnel while it is being made.
 *
 * The info line sits UNDER each option rather than behind a hover tooltip. The
 * whole point of the copy is the word "after" — hiding it behind a hover makes
 * it something you find only if you already suspected you needed it, and the
 * people who need it most are the ones who don't. "Fix the label, not the
 * tooltip."
 */
export default function TargetPicker({ eventName, value, onPick, disabled }) {
  if (!eventName) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-[12px] text-slate/70">
        Pick an event on the left.
      </div>
    );
  }

  return (
    <div className="max-h-[22rem] overflow-y-auto p-3">
      <p className="mb-2 text-[12px] text-slate">
        When does <span className="font-mono text-ink">{eventName}</span> happen?
      </p>
      {TARGET_GROUPS.map((group) => (
        <div key={group.title} className="mb-3 last:mb-0">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate/60">{group.title}</p>
          <div className="space-y-1">
            {group.options.map((opt) => {
              const selected = value === opt.event;
              return (
                <button
                  key={opt.event}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(opt.event)}
                  className={`w-full rounded-md border px-2.5 py-2 text-left transition-colors disabled:opacity-50 ${
                    selected ? "border-plum bg-plum/5" : "border-ink/10 hover:border-ink/25"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {selected && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-plum" />}
                    <span className="text-[13px] font-medium text-ink">{opt.label}</span>
                  </span>
                  {opt.info && <span className="mt-0.5 block text-[11px] leading-snug text-slate/80">{opt.info}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
