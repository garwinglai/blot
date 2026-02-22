"use client";

/**
 * Single copy group selector (Primary text, Headlines, or CTA).
 * User picks one option; selection highlights.
 */
export default function CopyGroupSelector({ label, items, selectedIndex, onSelect }) {
  if (!items?.length) return null;
  const safeIndex = Math.max(0, Math.min(selectedIndex ?? 0, items.length - 1));

  return (
    <div className="space-y-1.5">
      <p className="font-medium text-slate/80 text-[10px] uppercase tracking-wide">{label}</p>
      <div className="space-y-1">
        {items.map((item, i) => {
          const text = typeof item === "string" ? item : item?.text ?? "";
          const isSelected = i === safeIndex;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(i)}
              className={`
                w-full text-left px-2.5 py-2 rounded text-[11px] transition-colors
                border-l-2
                ${isSelected ? "border-plum bg-plum/10 text-ink" : "border-slate/20 hover:bg-slate/5 text-slate/80"}
              `}
            >
              <span className="line-clamp-2">{text || "—"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
