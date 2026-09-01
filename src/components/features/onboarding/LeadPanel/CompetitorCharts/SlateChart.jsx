"use client";

import ChartCard, { Legend } from "./ChartCard";

export const BUCKETS = [
  { key: "proven", label: "Running 90+ days", className: "bg-sage-deep" },
  { key: "building", label: "30 to 90 days", className: "bg-amber-deep" },
  { key: "testing", label: "Under 30 days", className: "bg-apricot-deep" },
];

/**
 * One bar per rival: how big their live slate is, and how much of it is proven.
 *
 * ⚠️ WIDTH IS VOLUME AND COLOUR IS AGE, SO ONE CHART ANSWERS BOTH QUESTIONS.
 * These started as two — a bar chart of ad counts and a separate stacked bar of
 * durability — and stacked above each other they made the reader compare two
 * pictures of the same six numbers. A rival running eleven ads of which three
 * are proven is one fact about how they buy, not two.
 *
 * ⚠️ BARS ARE SCALED TO THE BIGGEST SLATE, NOT EACH TO ITS OWN WIDTH. Filling
 * every row edge to edge would make a brand with two ads look like a brand with
 * eleven, which is the exact comparison this chart exists to make.
 */
export default function SlateChart({ brands, read }) {
  const rows = brands.filter((b) => b.stats?.live > 0);
  if (!rows.length) return null;

  const max = Math.max(...rows.map((b) => b.stats.live));
  const totals = BUCKETS.map((b) => ({
    ...b,
    count: rows.reduce((n, r) => n + (r.stats.durability?.[b.key] || 0), 0),
  }));

  return (
    <ChartCard
      title="How much creative they keep live"
      hint="Each bar is one competitor's live ads, coloured by how long each has been running."
      read={read}
    >
      <div className="space-y-2.5">
        {rows.map((b) => (
          <div key={b.page_id || b.page_name}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[12.5px] text-ink">{b.page_name}</span>
              <span className="shrink-0 text-[11.5px] tabular-nums text-slate">
                {b.stats.live} live
                {b.stats.durability.proven > 0 && (
                  <span className="text-sage-deep"> · {b.stats.durability.proven} proven</span>
                )}
              </span>
            </div>
            {/* gap-px keeps a hairline of the track between segments, so two
                adjacent colours never read as one bar of a third colour. */}
            <div className="flex h-2.5 gap-px overflow-hidden rounded-full bg-silver/15">
              {BUCKETS.map(({ key, className }) => {
                const n = b.stats.durability?.[key] || 0;
                if (!n) return null;
                return (
                  <span
                    key={key}
                    className={className}
                    style={{ width: `${(n / max) * 100}%` }}
                    title={`${b.page_name}: ${n} ads`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Legend items={totals} />
    </ChartCard>
  );
}
