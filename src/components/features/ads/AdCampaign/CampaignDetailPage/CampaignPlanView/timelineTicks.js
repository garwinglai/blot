/**
 * Where the timeline's markers and day labels go.
 *
 * ⚠️ Pure, so the arithmetic is testable. Day 1 sits at the left edge and the last day
 * at the right edge, and every day between is placed on that same scale, so a pin and
 * the label under it can never disagree.
 *
 * Labels that would land on top of each other are dropped, not nudged: a nudged label
 * names a spot on the bar it is not under. The last day always keeps its label, since
 * it is the one that says how long the flight is. Every checkpoint stays in the table
 * below, so a dropped label loses nothing.
 */
export function dayPosition(day, durationDays) {
  if (!(durationDays > 1)) return 0;
  return ((day - 1) / (durationDays - 1)) * 100;
}

export function timelineTicks(durationDays, days = [], minGapPct = 6) {
  if (!(durationDays > 0)) return [];
  const sorted = [...new Set([1, ...days, durationDays])]
    .filter((d) => Number.isFinite(d) && d >= 1 && d <= durationDays)
    .sort((a, b) => a - b);

  const kept = [];
  for (const day of sorted) {
    const prev = kept[kept.length - 1];
    const tooClose = prev !== undefined && dayPosition(day, durationDays) - dayPosition(prev, durationDays) < minGapPct;
    if (!tooClose) kept.push(day);
    else if (day === durationDays && kept.length > 1) kept[kept.length - 1] = day;
  }
  return kept.map((day) => ({ day, pct: dayPosition(day, durationDays) }));
}

/** Pull the edge markers inside the bar instead of hanging half off it. */
export function edgeShift(pct) {
  if (pct <= 0) return "translate-x-0";
  if (pct >= 100) return "-translate-x-full";
  return "-translate-x-1/2";
}
