/**
 * The one visual definition of a "pick something" control.
 *
 * ⚠️ THESE SIT WITHIN A FEW PIXELS OF EACH OTHER ON ONE SCREEN. The campaign
 * page shows the date range in its tabs row, the linked product directly above
 * it, and the trend chart's granularity + metric dropdowns just below — four
 * controls doing the same job. They had three different treatments between them
 * (silver-filled and bordered, slate-tinted and borderless, a rounded-full chip)
 * and three different chevrons, which read as three unrelated kinds of thing.
 * One definition, imported by all of them, so a change to how a filter looks is
 * one change rather than four.
 *
 * Written as whole literal class strings on purpose: Tailwind scans source text,
 * so a class assembled from fragments generates no CSS at all.
 */
export const FILTER_TRIGGER =
  "appearance-none bg-silver/30 border border-silver/50 rounded-lg text-ink outline-none hover:border-slate/70 focus-visible:border-slate transition-colors";

// Padding leaves room on the right for the absolutely positioned chevron below.
export const FILTER_SIZES = {
  sm: "pl-2.5 pr-7 py-1 text-xs",
  md: "pl-3 pr-8 py-1.5 text-sm",
};

export const FILTER_ICON = {
  sm: "w-3.5 h-3.5 right-1.5",
  md: "w-4 h-4 right-2",
};
