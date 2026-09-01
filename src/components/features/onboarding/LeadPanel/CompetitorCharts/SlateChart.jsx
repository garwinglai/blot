"use client";

const BUCKETS = [
  { key: "proven", label: "90+ days", className: "bg-sage-deep" },
  { key: "building", label: "30 to 90", className: "bg-amber-deep" },
  { key: "testing", label: "Under 30", className: "bg-apricot-deep" },
];

/**
 * One bar per rival: how big their live slate is, and how much of it is proven.
 *
 * ⚠️ WIDTH IS VOLUME AND COLOUR IS AGE, SO ONE CHART ANSWERS BOTH QUESTIONS.
 * These were two charts first, and stacked they made the reader compare two
 * pictures of the same six numbers. A rival running eleven ads of which six are
 * proven is one fact about how they buy, not two.
 *
 * ⚠️ BARS ARE SCALED TO THE BIGGEST SLATE, NOT EACH TO ITS OWN WIDTH. Filling
 * every row edge to edge would make a brand with two ads look like a brand with
 * eleven, which is the comparison this chart exists to make.
 *
 * ⚠️ NO CARD, NO TITLE, NO HINT LINE. It had all three, inside a bordered card,
 * beside two more bordered cards each with their own title, hint, legend and
 * paragraph — and the tab became a wall. The section header above says what
 * these are; a bar labelled with a brand name and "11 live · 6 proven" does not
 * also need a sentence explaining that it is a bar.
 */
export default function SlateChart({ brands }) {
  const rows = brands.filter((b) => b.stats?.live > 0);
  if (!rows.length) return null;

  const max = Math.max(...rows.map((b) => b.stats.live));
  const shown = BUCKETS.filter((b) => rows.some((r) => r.stats.durability?.[b.key] > 0));

  return (
    <div>
      <div className="space-y-3">
        {rows.map((b) => (
          <div key={b.page_id || b.page_name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13px] text-ink">{b.page_name}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-slate">
                {b.stats.live} live
                {b.stats.durability.proven > 0 && (
                  <span className="text-sage-deep"> · {b.stats.durability.proven} proven</span>
                )}
              </span>
            </div>
            {/* gap-px keeps a hairline of the track between segments, so two
                adjacent colours never read as one bar of a third colour. */}
            <div className="flex h-2 gap-px overflow-hidden rounded-full bg-silver/15">
              {BUCKETS.map(({ key, className }) => {
                const n = b.stats.durability?.[key] || 0;
                return n ? (
                  <span key={key} className={className} style={{ width: `${(n / max) * 100}%` }} />
                ) : null;
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Only the buckets actually on screen. A legend entry for a colour no bar
          uses asks the reader to hold a distinction that is not being drawn. */}
      <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5">
        {shown.map((b) => (
          <span key={b.key} className="flex items-center gap-1.5 text-[11.5px] text-slate">
            <span className={`h-2 w-2 shrink-0 rounded-[2px] ${b.className}`} />
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}
