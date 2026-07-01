"use client";

import { formatCurrency } from "../shared";

export default function TopSegments({ health }) {
  const segment = health?.signals?.segment;
  if (!segment?.top_segments && !segment?.best && !segment?.worst) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Segments</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-6 text-center text-sm text-slate">
          Need 20+ conversions for segment analysis
        </div>
      </section>
    );
  }

  const best = segment.best || segment.top_segments?.filter((s) => s.status === "efficient") || [];
  const worst = segment.worst || segment.top_segments?.filter((s) => s.status === "wasteful") || [];

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Segments</h2>
      <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-4">
        <SegmentTable title="Top performers" segments={best} color="text-emerald-600" />
        <SegmentTable title="Underperformers" segments={worst} color="text-red-500" />
      </div>
    </section>
  );
}

function SegmentTable({ title, segments, color }) {
  if (!segments?.length) {
    return (
      <div className="rounded-lg border border-slate/10 bg-card/50 p-4">
        <p className="text-sm font-medium text-ink mb-2">{title}</p>
        <p className="text-xs text-slate/60">No data yet</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate/10 bg-card/50 p-4">
      <p className="text-sm font-medium text-ink mb-3">{title}</p>
      <div className="space-y-2">
        {segments.slice(0, 3).map((s, i) => (
          <div key={i} className="flex items-center justify-between text-sm">
            <span className="text-ink/80">{s.value || s.name} <span className="text-slate/40 text-xs">({s.type || s.breakdown_type})</span></span>
            <span className={`font-medium tabular-nums ${color}`}>{formatCurrency(s.cpa_cents / 100)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
