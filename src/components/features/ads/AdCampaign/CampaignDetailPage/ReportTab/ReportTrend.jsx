"use client";

import { readReportTrend, formatTrendValue } from "@/lib/ads/report/readReportTrend";

/**
 * The money, day by day, against the line it has to clear.
 *
 * ⚠️ NOT A RECHARTS CHART, AND THAT IS DELIBERATE. This is a row of bars against one horizontal
 * rule. `ReportChart` exists for the comparison Blot chooses to make in its own words, and it
 * carries an axis, a grid and a tooltip that a seven-bar strip does not need and cannot fit on a
 * narrow panel. The rule here IS the axis.
 *
 * ⚠️ THE LAST DAYS ARE FADED, NOT MISSING. Meta keeps crediting conversions to a day for about a
 * week, so the newest bars are always short. Faded says "not final yet"; drawing them solid
 * would report a downturn on a healthy campaign every single time.
 */
export default function ReportTrend({ facts }) {
  const t = readReportTrend(facts);
  if (!t) return null;

  const linePct = t.line == null ? null : Math.min(100, (t.line / t.max) * 100);

  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-ink">{t.label}, by day</h3>
        {t.lineLabel && <span className="text-[11.5px] text-plum">{t.lineLabel}</span>}
      </div>

      <div className="relative mt-3 h-20">
        {/* The bar to beat. Drawn across the bars rather than described beside them. */}
        {linePct != null && (
          <div className="absolute inset-x-0 z-10 border-t border-dashed border-plum/70" style={{ bottom: `${linePct}%` }} />
        )}
        <div className="absolute inset-0 flex items-end gap-1.5">
          {t.points.map((p, i) => (
            <Bar key={`${p.label}-${i}`} point={p} max={t.max} unit={t.unit} />
          ))}
        </div>
      </div>

      <div className="mt-1.5 flex justify-between text-[10.5px] text-slate">
        <span>{t.points[0]?.label}</span>
        <span>{t.points.at(-1)?.label}</span>
      </div>

      {t.blankDays > 0 && (
        <p className="mt-2 text-[12px] text-slate">
          {t.blankDays} {t.blankDays === 1 ? "day" : "days"} brought nothing back at all.
        </p>
      )}
    </section>
  );
}

function Bar({ point, max, unit }) {
  const height = point.value == null ? 0 : Math.max(2, (point.value / max) * 100);
  // A day with nothing to judge is a hairline, not a gap: the week keeps its shape.
  const tone = point.value == null
    ? "bg-silver/50"
    : point.meets === false
      ? "bg-silver"
      : "bg-plum";
  return (
    <div
      className="group relative flex-1"
      title={`${point.label}: ${point.value == null ? "nothing" : formatTrendValue(point.value, unit)}${point.settling ? " (still settling)" : ""}`}
    >
      <div
        className={`rounded-t-[2px] ${tone} ${point.settling ? "opacity-45" : ""}`}
        style={{ height: `${height}%`, minHeight: "2px" }}
      />
    </div>
  );
}
