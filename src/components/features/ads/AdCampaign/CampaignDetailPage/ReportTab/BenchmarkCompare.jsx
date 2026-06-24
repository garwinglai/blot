"use client";

const value = (m) => (m.unit === "cents" ? `$${(m.your_value / 100).toFixed(2)}` : `${Number(m.your_value).toFixed(2)}%`);
const range = (m) =>
  m.unit === "cents" ? `$${(m.low / 100).toFixed(2)} to $${(m.high / 100).toFixed(2)}` : `${m.low}% to ${m.high}%`;

// Position vs the typical range, colored by whether that direction is good. Facts
// come pre-computed (position + lower_is_better); we only phrase + color them.
function verdict(m) {
  if (m.position === "in_range") return { label: "In the normal range", cls: "text-slate" };
  const good = m.lower_is_better ? m.position === "below" : m.position === "above";
  const word = m.position === "above" ? "Higher" : "Lower";
  return { label: `${word} than typical`, cls: good ? "text-emerald-600" : "text-apricot" };
}

/**
 * How it compares — this campaign's CPM / click rate / conversion rate against the
 * typical range for its business. When the ranges are an AI estimate (not the
 * owner's own history) we say so, plainly, beneath the rows.
 */
export default function BenchmarkCompare({ comparison }) {
  if (!comparison?.metrics?.length) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate mb-3">How it compares</p>
      <div className="space-y-2.5">
        {comparison.metrics.map((m) => {
          const v = verdict(m);
          return (
            <div key={m.key} className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="text-slate shrink-0">{m.label}</span>
              <div className="flex items-baseline gap-2 text-right min-w-0">
                <span className="font-semibold text-ink tabular-nums">{value(m)}</span>
                <span className="text-slate/55 tabular-nums truncate">typical {range(m)}</span>
                <span className={`shrink-0 font-medium ${v.cls}`}>{v.label}</span>
              </div>
            </div>
          );
        })}
      </div>
      {comparison.ai_generated && (
        <p className="text-[10px] text-slate/50 mt-3 leading-relaxed">
          Typical ranges are an AI estimate for your industry and season
          {comparison.sources?.length ? `, drawn from ${comparison.sources.slice(0, 2).join(", ")}` : ""}, not your own past results.
        </p>
      )}
    </div>
  );
}
