"use client";

/**
 * The frame every competitor chart sits in: a question, the plot, and one line
 * of Blot's read underneath.
 *
 * ⚠️ THE HEADING IS THE QUESTION THE CHART ANSWERS, NOT THE QUANTITY IT PLOTS.
 * "Ad count by advertiser" tells a reader what the axis is, which they can
 * already see. "How much creative they keep live" tells them why they should
 * care, and it is the difference between a dashboard and a briefing.
 *
 * ⚠️ THE READ IS OPTIONAL AND THE CHART NEVER WAITS FOR IT. It comes from a
 * model call that can fail, and a chart with no sentence under it is still a
 * chart. The old snapshot lost its whole section when that call returned
 * nothing — a live run stored an empty array and the tab rendered numbers with
 * no analysis anywhere.
 */
export default function ChartCard({ title, hint, read, children }) {
  return (
    <section className="rounded-xl border border-silver/20 bg-card p-4">
      <h4 className="text-[13.5px] font-semibold leading-tight text-ink">{title}</h4>
      {hint && <p className="mt-0.5 text-[12px] leading-snug text-slate">{hint}</p>}

      <div className="mt-3.5">{children}</div>

      {read && (
        /* A rule rather than a tinted box: this is Blot talking about the chart
           directly above it, so it reads as a caption on that chart instead of
           as a fourth element competing with it. */
        <p className="mt-3.5 border-t border-silver/15 pt-3 text-[12.5px] leading-relaxed text-slate">
          {read}
        </p>
      )}
    </section>
  );
}

/**
 * The shared legend. Swatch plus word, always — the three durability colours
 * carry a verdict, and a verdict that only exists as a hue is unreadable to
 * anyone who cannot separate the hues.
 */
export function Legend({ items }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.filter((i) => i.count > 0).map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-[11.5px] text-slate">
          <span className={`h-2 w-2 shrink-0 rounded-[2px] ${i.className}`} />
          {i.label}
          <span className="tabular-nums text-ink">{i.count}</span>
        </span>
      ))}
    </div>
  );
}
