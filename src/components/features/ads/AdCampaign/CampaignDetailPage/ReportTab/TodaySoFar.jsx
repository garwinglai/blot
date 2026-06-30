"use client";

const TONE = { good: "text-emerald-600", bad: "text-red-600", flat: "text-slate/60" };

const money0 = (cents) => `$${Math.round((cents || 0) / 100).toLocaleString()}`;
const money2 = (cents) => `$${((cents || 0) / 100).toFixed(2)}`;
const pct = (n) => (n != null ? `${Number(n).toFixed(2)}%` : "—");

// Today vs the recent baseline for one rate metric, as a bare arrow + %. lowerBetter
// null = neutral tone (frequency, where up isn't simply "bad").
function compare(today, base, lowerBetter) {
  if (today == null || base == null || base === 0) return null;
  const diff = ((today - base) / base) * 100;
  if (Math.abs(diff) < 1) return { text: "flat", tone: "flat" };
  const up = diff > 0;
  const tone = lowerBetter == null ? "flat" : (lowerBetter ? !up : up) ? "good" : "bad";
  return { text: `${up ? "▲" : "▼"} ${Math.abs(Math.round(diff))}%`, tone };
}

/**
 * Today so far — a partial, in-progress day. A quiet pacing strip, NOT the verdict (the
 * read above and the ads below own the attention). Four numbers in an even row, each
 * with a small directional arrow vs the recent baseline so the owner sees which way
 * today is leaning at a glance. The full trend lives in the read; this is a glance.
 */
export default function TodaySoFar({ trajectory }) {
  const today = trajectory?.today;
  if (!today) return null;
  const base = trajectory?.snapshots?.last_7d || {};

  const stats = [
    { key: "spend", value: money0(today.spend_cents), label: "spent" },
    { key: "ctr", value: pct(today.ctr_pct), label: "click rate", cmp: compare(today.ctr_pct, base.ctr_pct, false) },
    { key: "cpm", value: money2(today.cpm_cents), label: "per 1,000 views", cmp: compare(today.cpm_cents, base.cpm_cents, true) },
    { key: "freq", value: (today.frequency ?? 0).toFixed(2), label: "frequency", cmp: compare(today.frequency, base.frequency, null) },
  ];

  return (
    <div className="rounded-lg border border-slate/10 bg-slate/[0.02] px-3.5 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate/70">
        Today so far <span className="font-normal normal-case tracking-normal text-slate/50">· partial day</span>
      </p>
      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
        {stats.map((m) => (
          <div key={m.key}>
            <p className="text-[15px] font-medium text-ink leading-none tabular-nums">
              {m.value}
              {m.cmp && <span className={`ml-1.5 text-[11px] font-normal ${TONE[m.cmp.tone]}`}>{m.cmp.text}</span>}
            </p>
            <p className="text-[11px] text-slate/70 mt-1.5">{m.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
