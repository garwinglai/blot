/**
 * What each piece of evidence says one result costs, as bars on one scale, with the goal
 * (and break-even, when known) marked on every bar. A benchmark's range shows as a paler
 * band behind its bar.
 */
const LINE_TONE = { Goal: "bg-ink", "Break-even": "bg-apricot-deep" };

export default function CostBars({ title, rows = [], lines = [] }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.flatMap((r) => [r.cents || 0, r.high_cents || 0]), ...lines.map((l) => l.cents || 0)) * 1.08 || 1;
  const pct = (cents) => `${Math.min(100, (Math.max(0, cents) / max) * 100)}%`;
  return (
    <div className="my-3 rounded-xl border border-silver/50 bg-card px-4 py-3">
      {title && <div className="text-[12px] font-semibold text-ink">{title}</div>}
      <div className="mt-3 space-y-3.5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="text-ink">{row.label}</span>
              <span className="font-semibold tabular-nums text-ink">{row.display}</span>
            </div>
            <div className="relative mt-1.5 h-2 rounded-full bg-silver/30">
              {row.low_cents > 0 && row.high_cents > row.low_cents && (
                <div className="absolute inset-y-0 rounded-full bg-plum/20" style={{ left: pct(row.low_cents), width: pct(row.high_cents - row.low_cents) }} />
              )}
              <div className="absolute inset-y-0 left-0 rounded-full bg-plum/70" style={{ width: pct(row.cents) }} />
              {lines.map((line) => (
                <div
                  key={line.label}
                  className={`absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full ${LINE_TONE[line.label] || "bg-ink"}`}
                  style={{ left: pct(line.cents) }}
                />
              ))}
            </div>
            {row.note && <div className="mt-1 text-[11px] leading-snug text-slate">{row.note}</div>}
          </div>
        ))}
      </div>
      {lines.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-silver/40 pt-2 text-[11px] text-slate">
          {lines.map((line) => (
            <span key={line.label} className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-3 w-0.5 rounded-full ${LINE_TONE[line.label] || "bg-ink"}`} />
              {line.label} <span className="font-semibold tabular-nums text-ink">{line.display}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
