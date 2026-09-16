/**
 * Label and value rows, with the reason under a value when there is one. Used for the
 * settings, the budget, the test and the buyer, so every one of them reads the same way.
 * Side by side once the chat is wide enough, stacked when it isn't: measured on the chat
 * column, which a panel can make narrow on a wide screen.
 */
export default function FactRows({ rows = [] }) {
  if (!rows.length) return null;
  return (
    <div className="@container my-3 overflow-hidden rounded-xl border border-silver/50 bg-card">
      {rows.map((row, i) => (
        <div
          key={`${row.label}-${i}`}
          className={`grid gap-x-4 gap-y-0.5 px-4 py-2.5 @md:grid-cols-[minmax(6.5rem,9.5rem)_1fr] ${i ? "border-t border-silver/40" : ""}`}
        >
          <div className="pt-px text-[12px] leading-relaxed text-slate">{row.label}</div>
          <div className="min-w-0">
            <div className="text-[13px] leading-relaxed text-ink">{row.value}</div>
            {row.note && <div className="mt-0.5 text-[12px] leading-relaxed text-slate">{row.note}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
