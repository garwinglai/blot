"use client";

/**
 * By ad — the per-ad breakdown: which ad is carrying the campaign and which are
 * dragging it. Each ad shows its result count, its cost per result, a spend-share
 * bar, and a learning chip ("Done learning" once there's enough data to judge it,
 * "Still learning" while it's gathering). Sorted best cost first; ads with no
 * results yet fall to the bottom.
 */
export default function ReportBreakdown({ ads = [], econ = {} }) {
  if (!ads || ads.length < 2) return null;

  const noun = econ.result_label ? `per ${econ.result_label.toLowerCase()}` : "per result";
  const plural = econ.result_label ? `${econ.result_label.toLowerCase()}s` : "results";

  const withCost = ads.filter((a) => a.cpa_cents != null && a.cpa_cents > 0).sort((a, b) => a.cpa_cents - b.cpa_cents);
  const noCost = ads.filter((a) => !(a.cpa_cents != null && a.cpa_cents > 0));
  const rows = [...withCost, ...noCost];

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate mb-3.5">By ad</p>
      <div className="space-y-3.5">
        {rows.map((a, i) => (
          <Row
            key={a.name || i}
            name={a.name}
            spendPct={a.spend_pct}
            count={a.conversions || 0}
            plural={plural}
            value={a.cpa_cents > 0 ? `$${(a.cpa_cents / 100).toFixed(2)} ${noun}` : "No results yet"}
            hasValue={a.cpa_cents > 0}
            learned={!!a.sufficient}
          />
        ))}
      </div>
    </div>
  );
}

function Row({ name, spendPct, count, plural, value, hasValue, learned }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[12px] text-ink font-medium truncate w-32">{name}</span>
      <div className="flex-1 h-1.5 rounded-full bg-slate/15 overflow-hidden">
        {spendPct != null && <div className="h-full rounded-full bg-plum/50" style={{ width: `${spendPct}%` }} />}
      </div>
      <div className="shrink-0 text-right">
        <p className={`text-[12px] font-medium tabular-nums ${hasValue ? "text-ink" : "text-slate italic"}`}>{value}</p>
        <p className="text-[10px] text-slate">
          {count.toLocaleString()} {plural} · <span className={learned ? "text-emerald-600" : "text-slate"}>{learned ? "Done learning" : "Still learning"}</span>
        </p>
      </div>
    </div>
  );
}
