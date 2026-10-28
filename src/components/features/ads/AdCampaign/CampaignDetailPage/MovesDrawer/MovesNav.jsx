"use client";

/**
 * The drawer's left rail: one jump per section, with how many items it holds.
 * The section in view is the one marked, so the rail also says where you are.
 *
 * Sized to its longest label, not a fixed width: "Recommended (12)" has to stay on one line.
 * One weight for every item, so the column does not twitch wider as the marked one moves.
 */
export default function MovesNav({ items, active, onPick }) {
  return (
    <nav aria-label="Recommended actions sections" className="min-w-36 shrink-0 border-r border-slate/12 py-4 pl-4 pr-3">
      <ul className="space-y-1">
        {items.map((item) => {
          const on = item.key === active;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => onPick(item.key)}
                aria-current={on ? "true" : undefined}
                className={`w-full whitespace-nowrap rounded-md px-2 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
                  on ? "bg-slate/10 text-ink" : "text-slate hover:text-ink"
                }`}
              >
                {item.label} <span className="tabular-nums">({item.count})</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
