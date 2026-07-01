"use client";

/**
 * MetricStat — the shared number+label atom. One source of truth for how a
 * metric reads (label weight, number size, optional sub) so campaign / ad set /
 * ad surfaces stay visually identical.
 */
export default function MetricStat({ label, value, sub }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-slate/60 mb-0.5">{label}</p>
      <p className="text-sm font-medium text-ink tabular-nums truncate" title={typeof value === "string" ? value : undefined}>
        {value}
      </p>
      {sub && <p className="text-[11px] text-slate/60 tabular-nums truncate">{sub}</p>}
    </div>
  );
}
