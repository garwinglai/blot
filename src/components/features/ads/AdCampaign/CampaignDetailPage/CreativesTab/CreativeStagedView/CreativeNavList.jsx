"use client";

import { CheckIcon } from "@heroicons/react/24/solid";

/**
 * Left nav for the chat-driven creative editor. Groups cohort_drafts.creatives
 * by their `angle.label` (or "Unassigned" if no angle yet) into expandable
 * sections, with each ad listed under its angle and a status indicator.
 *
 * Click an ad → focuses it in the preview pane. Click an angle header → toggles
 * the section. No edits happen here — chat is the editor; this is read-only
 * navigation.
 *
 * Status indicators per ad:
 *   - empty (◯ outline circle)
 *   - in_progress (◔ partial dot)
 *   - complete (✓ filled check)
 */
export default function CreativeNavList({ creatives, focusedAdIndex, onFocus }) {
  const grouped = groupByAngle(creatives);

  return (
    <nav className="h-full overflow-y-auto px-2 py-3 space-y-3">
      {grouped.map(({ label, items }) => (
        <div key={label}>
          <p className="px-2 mb-1 text-[10px] uppercase tracking-wide font-semibold text-slate/55">
            {label}
          </p>
          <ul className="space-y-0.5">
            {items.map((c) => {
              const isFocused = c.ad_index === focusedAdIndex;
              return (
                <li key={c.ad_index}>
                  <button
                    type="button"
                    onClick={() => onFocus?.(c.ad_index)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[12px] text-left transition-colors ${
                      isFocused
                        ? "bg-plum/10 text-plum"
                        : "text-ink hover:bg-slate/5"
                    }`}
                  >
                    <StatusIndicator status={c.status} />
                    <span className="flex-1 truncate">Ad {c.ad_index + 1}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function StatusIndicator({ status }) {
  if (status === "complete") {
    return (
      <span className="shrink-0 w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center">
        <CheckIcon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span className="shrink-0 w-4 h-4 rounded-full border border-plum/60 bg-plum/10" />
    );
  }
  return (
    <span className="shrink-0 w-4 h-4 rounded-full border border-slate/25" />
  );
}

function groupByAngle(creatives) {
  const groups = new Map();
  for (const c of creatives || []) {
    const label =
      c.angle?.label ||
      c.angle?.framework ||
      "Unassigned";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(c);
  }
  // Keep insertion order: angles appear in the order their first ad was created.
  return Array.from(groups.entries()).map(([label, items]) => ({
    label,
    items: items.sort((a, b) => (a.ad_index ?? 0) - (b.ad_index ?? 0)),
  }));
}
