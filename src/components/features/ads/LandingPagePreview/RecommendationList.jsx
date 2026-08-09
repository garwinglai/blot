"use client";

/**
 * The right column: what Blot would change, in the order it costs money.
 *
 * Each row is a control, not a label — clicking it takes the page next to it to the spot the
 * recommendation is about. That is the whole reason this panel sits beside the page instead of on
 * top of it: the old version wrote the fix ON the screenshot, which covered the very thing it was
 * describing and made both unreadable.
 */
export default function RecommendationList({ items, activeIndex, onSelect, viewport = "mobile" }) {
  if (!items.length) {
    return (
      <p className="text-[12px] leading-relaxed text-ink/55">
        Nothing to change on {viewport === "mobile" ? "the phone view" : "the desktop view"}. Blot read it and it holds up.
      </p>
    );
  }

  return (
    <ol className="space-y-1.5">
      {items.map((item, i) => {
        const active = i === activeIndex;
        const locatable = item.section != null;
        return (
          <li key={i}>
            <button
              type="button"
              onClick={() => onSelect(i)}
              aria-current={active ? "true" : undefined}
              className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                active
                  ? "border-plum bg-plum/[0.06]"
                  : "border-slate/12 bg-transparent hover:border-slate/25 hover:bg-coal/[0.02]"
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${
                    active ? "bg-plum text-paper" : "bg-slate/15 text-ink/60"
                  }`}
                >
                  {i + 1}
                </span>
                <div className="min-w-0">
                  {item.issue && (
                    <p className="text-[12px] font-medium leading-snug text-ink">{item.issue}</p>
                  )}
                  <p className={`text-[12px] leading-snug ${item.issue ? "mt-0.5 text-ink/60" : "text-ink"}`}>
                    {item.label}
                  </p>
                  {/* Says why clicking it does nothing, rather than leaving a dead row. */}
                  {!locatable && (
                    <p className="mt-1 text-[11px] text-ink/40">Applies to the whole page</p>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
