"use client";

/**
 * MetricStat — the shared number+label atom. One source of truth for how a
 * metric reads (label weight, number size, optional sub) so campaign / ad set /
 * ad surfaces stay visually identical.
 *
 * SIZE IS THE HIERARCHY. Every number in the app used to render at 14px, the
 * same size as a nav label, so a $4,200 budget and a breadcrumb carried equal
 * weight and the product read as a spreadsheet. The three sizes are a ranking,
 * not decoration — pick by how much the number decides:
 *
 *   lg   the one number a screen is about (total spend, the plan's budget)
 *   md   the headline numbers in a card's stat row — the default
 *   sm   metadata that happens to sit in a stat slot (a date range), and
 *        anything long enough that a bigger size would wrap
 *
 * `tabular-nums` everywhere so columns of figures line up and a changing value
 * doesn't jitter; `tracking-tight` on the large sizes because default tracking
 * reads loose on big numerals.
 */
const SIZES = {
  sm: "text-sm font-medium",
  md: "text-xl font-medium tracking-tight",
  lg: "text-3xl font-semibold tracking-tight",
};

export default function MetricStat({ label, value, sub, size = "md", wrap = false }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-0.5">{label}</p>
      <p
        className={`${SIZES[size] || SIZES.md} text-ink tabular-nums ${wrap ? "whitespace-normal break-words" : "truncate"}`}
        title={typeof value === "string" ? value : undefined}
      >
        {value}
      </p>
      {sub && <p className="text-[11px] text-slate tabular-nums truncate mt-0.5">{sub}</p>}
    </div>
  );
}
