/**
 * The plan's four numbers as a two-column run: label left, figure right, a hairline under
 * each. No tiles, so the figures read as a summary of the brief rather than a dashboard.
 */
export default function NumberRun({ items = [] }) {
  if (!items.length) return null;
  return (
    <div className="@container my-3">
      <dl className="grid gap-x-8 gap-y-0 @sm:grid-cols-2">
        {items.map((item) => (
          <div key={item.label} className="flex items-baseline justify-between gap-4 border-b border-silver/50 py-1.5">
            <dt className="text-[12px] text-slate">{item.label}</dt>
            <dd className="m-0 text-right text-[13px] font-semibold tabular-nums text-ink">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
