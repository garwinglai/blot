"use client";

/**
 * A picker's concepts as they read in the thread, once the thread has moved past it.
 *
 * ⚠️ NOTHING WHILE IT IS LIVE. The composer is the checklist then (PickComposer), and the
 * same list printed above it would be the one thing the owner reads twice. Afterwards the
 * owner's own reply ("Run 1a and 2b") sits right under this, so the list is plain text.
 */
export default function PickList({ groups = [], stale = false }) {
  if (!stale || !groups.length) return null;
  return (
    <div className="my-3 space-y-3">
      {groups.map((group) => (
        <div key={group.label || "all"}>
          {group.label && <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-plum">{group.label}</p>}
          <ul className="mt-1 space-y-1">
            {group.items.map((item) => (
              <li key={item.id} className="flex gap-3 text-[14px] leading-snug">
                <span className="w-6 shrink-0 font-semibold text-ink/60 tabular-nums">{item.id}</span>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
