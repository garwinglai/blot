"use client";

const TONE = { good: "text-emerald-600", bad: "text-red-600", flat: "text-slate" };

const money0 = (cents) => `$${Math.round((cents || 0) / 100).toLocaleString()}`;
const money2 = (cents) => `$${((cents || 0) / 100).toFixed(2)}`;
const pct = (n) => (n != null ? `${Number(n).toFixed(2)}%` : "—");

// Today vs the 7-day baseline for one rate metric. lowerBetter null = neutral tone
// (e.g. frequency, where up isn't simply "bad").
function compare(today, base, lowerBetter) {
  if (today == null || base == null || base === 0) return null;
  const diff = ((today - base) / base) * 100;
  if (Math.abs(diff) < 1) return { text: "even with 7-day", tone: "flat" };
  const up = diff > 0;
  const tone = lowerBetter == null ? "flat" : (lowerBetter ? !up : up) ? "good" : "bad";
  return { text: `${up ? "▲" : "▼"} ${Math.abs(Math.round(diff))}% vs 7-day`, tone };
}

/**
 * Today so far — a partial, in-progress day shown against the recent baseline. It is
 * an at-a-glance pacing + acute-break read, NOT the verdict (the analysis above owns
 * that). Numbers run below a full day on purpose, so we say so rather than alarm.
 */
export default function TodaySoFar({ trajectory }) {
  const today = trajectory?.today;
  if (!today) return null;
  const base = trajectory?.snapshots?.last_7d || {};
  const avg = today.trailing_avg_daily_spend_cents;

  const stats = [
    { key: "spend", value: money0(today.spend_cents), label: avg ? `spent · ${money0(avg)}/day average` : "spent so far" },
    { key: "ctr", value: pct(today.ctr_pct), label: "click rate", cmp: compare(today.ctr_pct, base.ctr_pct, false) },
    { key: "cpm", value: money2(today.cpm_cents), label: "per 1,000 views", cmp: compare(today.cpm_cents, base.cpm_cents, true) },
    { key: "freq", value: (today.frequency ?? 0).toFixed(2), label: "frequency", cmp: compare(today.frequency, base.frequency, null) },
  ];

  return (
    <div className="rounded-lg border border-slate/12 bg-slate/[0.03] px-4 py-3.5">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate">Today so far</p>
        <p className="text-[11px] text-slate/80">Still in progress, so these run below a full day</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-9 gap-y-3">
        {stats.map((m) => (
          <div key={m.key}>
            <p className="text-[18px] font-semibold text-ink leading-none tracking-tight">{m.value}</p>
            <p className="text-[11px] text-slate mt-1.5">{m.label}</p>
            {m.cmp && <p className={`text-[11px] mt-0.5 ${TONE[m.cmp.tone]}`}>{m.cmp.text}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
