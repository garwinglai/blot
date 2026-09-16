/** The plan's headline numbers, two to a row, so the whole plan reads in one glance. */
export default function StatCards({ items = [] }) {
  if (!items.length) return null;
  return (
    <div className="my-3 grid grid-cols-2 gap-2">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-silver/50 bg-card px-3.5 py-3">
          <div className="text-[11px] text-slate">{item.label}</div>
          <div className="mt-0.5 text-[15px] font-semibold leading-snug text-ink">{item.value}</div>
          {item.note && <div className="mt-1 text-[11px] leading-snug text-slate">{item.note}</div>}
        </div>
      ))}
    </div>
  );
}
