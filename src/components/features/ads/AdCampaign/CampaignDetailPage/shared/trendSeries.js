/**
 * Build trend-chart series from daily insight rows (timeIncrement=1).
 *
 * Groups rows by the level being viewed (one line per ad set / per ad, or a
 * single campaign line), ranks groups by spend, keeps the top N so the chart
 * stays readable, and pivots into the date-keyed shape recharts wants.
 *
 * Note: campaign-level rows arrive pre-aggregated from Meta (one row per date,
 * no `level`), so the single "all" group never has to sum same-date rows.
 */

import { extractResultsFromInsightRow } from "./utils";
import { formatMoney, moneySymbol, minorUnitDivisor } from "@/lib/utils/money";

export const TREND_METRICS = [
  { key: "results", label: "Results" },
  { key: "spend", label: "Spend" },
  { key: "impressions", label: "Impressions" },
  { key: "reach", label: "Reach" },
  { key: "clicks", label: "Clicks" },
  { key: "cpa", label: "Cost / result" },
  { key: "roas", label: "ROAS" },
  { key: "ctr", label: "CTR" },
  { key: "frequency", label: "Frequency" },
];

// On-brand line palette tuned for contrast on the cream page.
export const TREND_COLORS = ["#795da5", "#b25a45", "#6fa388", "#7d8791", "#bba8cf", "#9b7fc4", "#d98c6b", "#4f7a63"];

// Most lines a single over-time chart will plot at once (campaign, ad set, and
// ad levels alike). Past this we truncate to the first N and lock the metric
// checkboxes so the chart stays readable.
export const MAX_TREND_LINES = 6;

export function metricValue(row, metric, objective) {
  switch (metric) {
    case "spend":
      return (row.spend || 0) / 100;
    case "results":
      return extractResultsFromInsightRow(row, objective);
    case "cpa": {
      const r = extractResultsFromInsightRow(row, objective);
      return r > 0 ? (row.spend || 0) / 100 / r : null;
    }
    case "roas": {
      const v = row.purchaseRoas?.[0]?.value;
      return v ? parseFloat(v) : null;
    }
    case "ctr":
      return row.ctr || null;
    case "frequency":
      return row.frequency || null;
    case "impressions":
      return row.impressions || 0;
    case "reach":
      return row.reach || 0;
    case "clicks":
      return row.clicks || 0;
    default:
      return null;
  }
}

// ⚠️ `v` HERE IS IN MAJOR UNITS (dollars/euros), not cents — the trend rows are
// built from Meta's already-divided figures. formatMoney takes minor units, so
// scale back up by the currency's divisor rather than assuming 100 (yen has none).
export function formatMetric(metric, v, currency = "USD") {
  if (v == null) return "—";
  switch (metric) {
    case "spend":
    case "cpa":
      return formatMoney(v * minorUnitDivisor(currency), currency, { precision: "exact" });
    case "roas":
      return `${v.toFixed(2)}x`;
    case "ctr":
      return `${v.toFixed(2)}%`;
    case "frequency":
      return v.toFixed(2);
    default:
      return v.toLocaleString();
  }
}

// Compact axis ticks — no decimals, k for thousands. The abbreviation is the
// point here, so this keeps a bare symbol prefix rather than going through
// formatMoney, which would spell out the grouped number an axis has no room for.
export function formatAxisValue(metric, v, currency = "USD") {
  if (v == null) return "";
  const prefix = metric === "spend" || metric === "cpa" ? moneySymbol(currency) : "";
  const suffix = metric === "roas" ? "x" : metric === "ctr" ? "%" : "";
  const n = Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : `${Math.round(v * 100) / 100}`;
  return `${prefix}${n}${suffix}`;
}

function groupKeyFor(row, level) {
  if (level === "adset") return row.adsetId || "unknown";
  if (level === "ad") return row.adId || "unknown";
  return "all";
}

export function buildTrend(rows, { metric, level = "campaign", labelFor, topN = 5, domain }) {
  // With no rows we still render the axis (the fixed window) so the empty state
  // shows real recent dates, just no lines.
  if (!Array.isArray(rows) || !rows.length) {
    return { data: domain ? domain.map((date) => ({ date })) : [], series: [] };
  }

  const groups = new Map();
  const dateSet = new Set();

  for (const row of rows) {
    const date = row.dateStart;
    if (!date) continue;
    dateSet.add(date);
    const key = groupKeyFor(row, level);
    if (!groups.has(key)) groups.set(key, { key, spend: 0, byDate: {}, name: null });
    const g = groups.get(key);
    g.spend += row.spend || 0;
    g.byDate[date] = metricValue(row, metric);
    if (!g.name) g.name = row.adsetName || row.adName || row.campaignName || null;
  }

  const dates = domain || Array.from(dateSet).sort();
  const ranked = Array.from(groups.values())
    .sort((a, b) => b.spend - a.spend)
    .slice(0, topN);

  const series = ranked.map((g, i) => ({
    id: g.key,
    label: (labelFor && labelFor(g.key)) || g.name || (level === "campaign" ? "Campaign" : g.key),
    color: TREND_COLORS[i % TREND_COLORS.length],
  }));

  const data = dates.map((date) => {
    const point = { date };
    for (const g of ranked) point[g.key] = g.byDate[date] ?? null;
    return point;
  });

  return { data, series };
}

/**
 * Multi-series builder: plots (entities in scope) × (selected metrics).
 *
 * - level "campaign": one entity (the campaign), so series = the metrics.
 * - level "adset"/"ad" with entity "all": one line per entity; when several
 *   metrics are checked, entities are trimmed so the total stays within `cap`.
 * - level "adset"/"ad" with a specific entity: series = that entity's metrics.
 *
 * Labels collapse to whichever dimension actually varies (entity, metric, or
 * "Entity · Metric" when both do).
 *
 * With `normalize` (used when several metrics are checked so their scales
 * differ), each series is indexed to 0-100% of its own peak for plotting via
 * `series.plotKey`; the raw value is kept under `series.id` for the tooltip.
 */
export function buildMultiTrend(rows, { metrics, level = "campaign", entity = "all", labelFor, domain, normalize = false, cap = MAX_TREND_LINES }) {
  const metricList = metrics && metrics.length ? metrics : ["results"];

  const entityKey = (row) =>
    level === "adset" ? row.adsetId || "unknown" : level === "ad" ? row.adId || "unknown" : "all";

  const dateSet = new Set();
  const byEntity = new Map();
  for (const row of rows || []) {
    const date = row.dateStart;
    if (!date) continue;
    dateSet.add(date);
    const key = entityKey(row);
    if (!byEntity.has(key)) byEntity.set(key, { key, spend: 0, rowsByDate: new Map(), name: null });
    const g = byEntity.get(key);
    g.spend += row.spend || 0;
    g.rowsByDate.set(date, row);
    if (!g.name) g.name = row.adsetName || row.adName || row.campaignName || null;
  }

  const nameOf = (key, fallback) => (labelFor && labelFor(key)) || fallback || key;

  let scope;
  if (level === "campaign") {
    scope = [{ key: "all", name: "Campaign" }];
  } else if (entity && entity !== "all") {
    scope = [{ key: entity, name: nameOf(entity, byEntity.get(entity)?.name) }];
  } else {
    const maxEntities = Math.max(1, Math.floor(cap / metricList.length));
    scope = Array.from(byEntity.values())
      .sort((a, b) => b.spend - a.spend)
      .slice(0, maxEntities)
      .map((g) => ({ key: g.key, name: nameOf(g.key, g.name) }));
  }

  const multiEntity = scope.length > 1;
  const multiMetric = metricList.length > 1;

  const series = [];
  let ci = 0;
  for (const ent of scope) {
    for (const m of metricList) {
      const mLabel = TREND_METRICS.find((x) => x.key === m)?.label || m;
      const label = multiEntity && multiMetric ? `${ent.name} · ${mLabel}` : multiEntity ? ent.name : mLabel;
      series.push({
        id: `${ent.key}__${m}`,
        entityKey: ent.key,
        entityName: ent.name,
        metric: m,
        metricLabel: mLabel,
        label,
        color: TREND_COLORS[ci % TREND_COLORS.length],
      });
      ci++;
    }
  }

  // Keep the first `cap` lines. The entity trim above already bounds the "all"
  // case; this also covers many metrics on a single entity (campaign / a chosen
  // ad set / ad). Truncating in place keeps the array reference.
  if (series.length > cap) series.length = cap;

  const dates = domain || Array.from(dateSet).sort();
  const data = dates.map((date) => {
    const point = { date };
    for (const s of series) {
      const row = byEntity.get(s.entityKey)?.rowsByDate.get(date);
      point[s.id] = row ? metricValue(row, s.metric) : null;
    }
    return point;
  });

  // Plot raw values by default; when normalizing, index each line to its own
  // peak (0-100%) under a separate key so the raw stays for the tooltip.
  for (const s of series) s.plotKey = s.id;
  if (normalize) {
    for (const s of series) {
      let max = 0;
      for (const pt of data) {
        const v = pt[s.id];
        if (typeof v === "number" && Math.abs(v) > max) max = Math.abs(v);
      }
      const denom = max || 1;
      const plotKey = `__n_${s.id}`;
      for (const pt of data) {
        const v = pt[s.id];
        pt[plotKey] = typeof v === "number" ? (v / denom) * 100 : null;
      }
      s.plotKey = plotKey;
    }
  }

  return { data, series };
}

// --- Right-edge anchoring -------------------------------------------------
// Extend the axis forward to the current period so the chart always ends on
// today / this week / this month — not the last period that happened to have
// data. Appended points carry only a date (no series values), so the axis
// grows while the lines still stop at the last real point. The target end
// follows the page filter: custom ranges end on their end date, "last_month"
// on the prior month, every other preset on the present.

function parseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function nextPeriod(date, granularity) {
  const d = new Date(date);
  if (granularity === "months") return new Date(d.getFullYear(), d.getMonth() + 1, 1);
  d.setDate(d.getDate() + (granularity === "weeks" ? 7 : 1));
  return d;
}
function targetEnd(granularity, datePreset) {
  let end;
  if (datePreset && typeof datePreset === "object" && datePreset.end) end = parseISO(datePreset.end);
  else if (datePreset === "last_month") {
    const n = new Date();
    end = new Date(n.getFullYear(), n.getMonth(), 0);
  } else end = new Date();
  return granularity === "months"
    ? new Date(end.getFullYear(), end.getMonth(), 1)
    : new Date(end.getFullYear(), end.getMonth(), end.getDate());
}

export function padTrendToEnd(data, granularity, datePreset) {
  if (!data.length) return data;
  const target = toISO(targetEnd(granularity, datePreset));
  const out = [...data];
  let cursor = nextPeriod(parseISO(out[out.length - 1].date), granularity);
  let guard = 0;
  while (toISO(cursor) <= target && guard < 1300) {
    out.push({ date: toISO(cursor) });
    cursor = nextPeriod(cursor, granularity);
    guard++;
  }
  return out;
}

// A recent date domain (ending on the current period) so the empty state can
// still render an x-axis with real dates — just no lines.
export function recentDomain(granularity, n) {
  const today = new Date();
  const out = [];
  if (granularity === "months") {
    for (let i = n - 1; i >= 0; i--) out.push(toISO(new Date(today.getFullYear(), today.getMonth() - i, 1)));
  } else {
    const step = granularity === "weeks" ? 7 : 1;
    for (let i = n - 1; i >= 0; i--) {
      out.push(toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i * step)));
    }
  }
  return out;
}
