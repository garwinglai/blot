/**
 * The day-by-day chart: money back per $1 on a campaign that sells, cost per result on one that
 * does not, each against the line it has to clear.
 *
 * ⚠️ THE SERIES IS ALREADY CHOSEN FOR US, AND CHOOSING AGAIN WOULD BE THE BUG. `gatherFacts`
 * builds `roas` for a revenue objective and `cpa` for every other one, so this picks up that
 * decision rather than re-deriving it from the objective and risking a chart whose label says
 * one thing and whose numbers are the other.
 *
 * ⚠️ A DAY IS NOT A VERDICT UNTIL IT SETTLES. Meta keeps crediting conversions to a day for a
 * week after it, so the most recent days are always low and a chart that drew them like the rest
 * would show a decline that is an artefact every single time. `settling` rides through to the
 * drawing, which fades them.
 *
 * Pure.
 */

const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);

/**
 * @param {Object} facts - the persisted fact sheet
 * @returns {Object|null} null when there is no series worth drawing
 */
export function readReportTrend(facts) {
  const daily = Array.isArray(facts?.funnel_over_time?.daily) ? facts.funnel_over_time.daily : [];
  // The money series, whichever of the two this campaign has. Nothing else earns the space.
  const series = daily.find((s) => s?.key === "roas") || daily.find((s) => s?.key === "cpa") || null;
  if (!series) return null;

  const isRoas = series.key === "roas";
  const line = isRoas ? 1 : centsToUnits(facts?.economics?.target_cpa_cents);

  const points = (Array.isArray(series.points) ? series.points : []).map((p) => {
    const value = num(p?.value);
    return {
      label: String(p?.label ?? ""),
      value,
      settling: p?.settling === true,
      // Null means the day produced nothing to judge, which is NOT the same as failing the line.
      meets: value == null || line == null ? null : (isRoas ? value >= line : value <= line),
    };
  });

  // Two real days is the floor for a shape. One bar is a number, and it already has one.
  const withValue = points.filter((p) => p.value != null);
  if (withValue.length < 2) return null;

  return {
    key: series.key,
    label: series.label || (isRoas ? "Return on ad spend" : "Cost per result"),
    unit: series.unit || (isRoas ? "x" : "$"),
    lowerIsBetter: !isRoas,
    points,
    line,
    lineLabel: line == null ? null : (isRoas ? "$1.00" : `goal ${formatMoney(line)}`),
    // Scale off the real values AND the line, so the line is never drawn off the top.
    max: Math.max(...withValue.map((p) => p.value), line ?? 0) || 1,
    blankDays: points.length - withValue.length,
  };
}

const centsToUnits = (c) => (typeof c === "number" && Number.isFinite(c) && c > 0 ? c / 100 : null);
const formatMoney = (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** How one point reads on its own: "1.42x", "$58.44", or nothing when the day produced none. */
export function formatTrendValue(value, unit) {
  if (value == null) return "";
  if (unit === "x") return `${value.toFixed(2)}x`;
  if (unit === "$") return formatMoney(value);
  return `${value}%`;
}
