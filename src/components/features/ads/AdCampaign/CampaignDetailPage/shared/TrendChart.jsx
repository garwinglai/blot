"use client";

import { useState, useRef, useEffect, useId } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useMetaInsights } from "@/hooks";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { SelectDropdown } from "@/components/ui";
import { useMoney } from "@/contexts/CurrencyContext";
import { TREND_METRICS, MAX_TREND_LINES, buildMultiTrend, padTrendToEnd, recentDomain, formatMetric, formatAxisValue } from "./trendSeries";
import CheckboxDropdown from "./CheckboxDropdown";

// Min px per period before the chart scrolls instead of squishing.
const MIN_POINT_WIDTH = 52;
// How many recent periods to draw on the x-axis when there's no data.
const EMPTY_POINTS = 9;

const GRANULARITIES = [
  { key: "months", label: "Months" },
  { key: "weeks", label: "Weeks" },
  { key: "days", label: "Days" },
];
const TIME_INCREMENT = { days: "1", weeks: "7", months: "monthly" };

function fmtAxisDate(d, grain) {
  if (!d) return "";
  const date = new Date(d);
  if (grain === "months") return date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function TrendTooltip({ active, payload, label, series, grain }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value != null);
  if (!rows.length) return null;

  // Pair each plotted line with its series + raw value (plot may be a 0-100%
  // index when normalizing; the tooltip always shows the real number).
  const items = rows.map((p) => {
    const s = series.find((x) => x.plotKey === p.dataKey);
    return { key: p.dataKey, s, raw: s ? p.payload?.[s.id] : p.value };
  });

  // Section by ad / ad set only when both entity and metric vary — otherwise
  // the single dimension is already the row label.
  const entityCount = new Set(items.map((i) => i.s?.entityKey)).size;
  const metricCount = new Set(items.map((i) => i.s?.metric)).size;
  const sectioned = entityCount > 1 && metricCount > 1;

  return (
    <div className="rounded-lg border border-slate/10 bg-card shadow-sm px-3 py-2 text-xs">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-1.5">{fmtAxisDate(label, grain)}</p>
      {sectioned ? <SectionedRows items={items} /> : <FlatRows items={items} />}
    </div>
  );
}

function MetricLine({ color, name, metric, raw }) {
  // Read the account currency here rather than threading it down through
  // FlatRows / SectionedRows, which exist only to group these lines.
  const { currency } = useMoney();
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 text-slate">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
        {name}
      </span>
      <span className="text-ink tabular-nums font-medium">{formatMetric(metric || "results", raw, currency)}</span>
    </div>
  );
}

function FlatRows({ items }) {
  return (
    <div className="space-y-1">
      {items.map(({ key, s, raw }) => (
        <MetricLine key={key} color={s?.color} name={s?.label || key} metric={s?.metric} raw={raw} />
      ))}
    </div>
  );
}

function SectionedRows({ items }) {
  // Group by entity, preserving the order the lines were drawn.
  const groups = new Map();
  for (const it of items) {
    const name = it.s?.entityName || "";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(it);
  }
  return (
    <div className="space-y-2">
      {[...groups].map(([name, groupItems]) => (
        <div key={name}>
          <p className="text-[10px] font-medium text-ink/70 mb-0.5">{name}</p>
          <div className="space-y-0.5">
            {groupItems.map(({ key, s, raw }) => (
              <MetricLine key={key} color={s?.color} name={s?.metricLabel} metric={s?.metric} raw={raw} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function LegendChip({ color, name }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-slate">
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
      {name}
    </span>
  );
}

// Bottom legend — sections by ad / ad set when both entity and metric vary,
// mirroring the tooltip; otherwise a flat chip list. "N max" pins right.
function TrendLegend({ series, atCap }) {
  const entityCount = new Set(series.map((s) => s.entityKey)).size;
  const metricCount = new Set(series.map((s) => s.metric)).size;
  const sectioned = entityCount > 1 && metricCount > 1;

  const groups = new Map();
  if (sectioned) {
    for (const s of series) {
      if (!groups.has(s.entityName)) groups.set(s.entityName, []);
      groups.get(s.entityName).push(s);
    }
  }

  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-3">
      {sectioned ? (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {[...groups].map(([name, items]) => (
            <div key={name}>
              <p className="text-[10px] font-medium text-ink/70 mb-0.5">{name}</p>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                {items.map((s) => (
                  <LegendChip key={s.id} color={s.color} name={s.metricLabel} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {series.map((s) => (
            <LegendChip key={s.id} color={s.color} name={s.label} />
          ))}
        </div>
      )}
      {atCap && <span className="shrink-0 text-[11px] text-slate">{MAX_TREND_LINES} max</span>}
    </div>
  );
}

/**
 * TrendChart — one or more metrics over time. Metrics are multi-select (each
 * checked metric is a line). At ad set / ad level an entity filter chooses a
 * single ad set / ad or "all" (a line per entity). Range follows the page
 * filter; granularity sets the bucketing. Defaults to All + Results + Days.
 */
export default function TrendChart({
  objectId,
  level = "campaign",
  entities = [],
  datePreset,
  rows: rowsProp,
  defaultMetric = "results",
  defaultGranularity = "days",
  defaultOpen = false,
  className = "",
}) {
  const [metrics, setMetrics] = useState([defaultMetric]);
  const [entity, setEntity] = useState("all");
  const [granularity, setGranularity] = useState(defaultGranularity);
  const { currency } = useMoney();
  // ⚠️ CLOSED BY DEFAULT, AND THAT IS A FETCH DECISION AS WELL AS A LAYOUT ONE.
  // On Ad Sets and Ads this chart sits on top of the table people came for, and
  // costs a Meta insights call with a time_increment breakdown to do it.
  // Collapsed it costs nothing at all — see the objectId gate below.
  //
  // The Campaign view passes defaultOpen, because there the trend is the thing
  // being looked at rather than something in front of it. The default is per
  // surface for that reason, not a global preference: it depends on whether the
  // chart is the content or is standing in front of the content.
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // `open` is a dependency because the scroll container does not exist while
    // collapsed — mount-only would leave horizontal wheel scrolling dead on
    // every chart the user expands.
  }, [open]);

  const fetched = useMetaInsights({
    // A null objectId is how this hook is told not to fetch. Collapsed means
    // nobody is looking, so nothing is asked of Meta until they open it.
    objectId: rowsProp || !open ? null : objectId,
    level: level !== "campaign" ? level : undefined,
    timeIncrement: TIME_INCREMENT[granularity],
    datePreset: rowsProp ? undefined : datePreset,
  });

  const rows = rowsProp || fetched.insights;
  const isLoading = rowsProp ? false : fetched.isLoading;

  const showEntity = level !== "campaign" && entities.length > 0;
  const labelFor = (id) => entities.find((e) => e.id === id)?.name;
  const entityOptions = [
    { key: "all", label: level === "ad" ? "All ads" : "All ad sets" },
    ...entities.map((e) => ({ key: e.id, label: e.name })),
  ];

  // Several metrics on one axis only make sense indexed to a common 0-100%
  // scale; a single metric keeps its real units.
  const normalize = metrics.length > 1;
  const { data, series } = buildMultiTrend(rows, { metrics, level, entity, labelFor, normalize });
  const hasData = rows.length > 0;
  // At the line cap, lock the unchecked metrics and flag it in the legend.
  const atCap = series.length >= MAX_TREND_LINES;
  const yMetric = metrics[0];
  const formatYAxis = normalize ? (v) => `${Math.round(v)}%` : (v) => formatAxisValue(yMetric, v, currency);
  // The axis spans the page's timeframe (padded forward to the current period);
  // the auto-scroll below brings the latest data to the right edge of the view.
  const chartData = hasData
    ? padTrendToEnd(data, granularity, datePreset)
    : recentDomain(granularity, EMPTY_POINTS).map((date) => ({ date }));

  // Open scrolled so the last point with data sits at the right edge of the
  // viewport (fully right — the current date — when there's no data). The axis
  // still reflects the full page timeframe; we just move the view.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const total = chartData.length;
    if (!total) return;
    const lastDataIndex = hasData ? data.length - 1 : total - 1;
    const perPoint = el.scrollWidth / total;
    const target = (lastDataIndex + 1) * perPoint - el.clientWidth + 32;
    el.scrollLeft = target > 0 ? target : 0;
  }, [rows, granularity, datePreset, entity, metrics, open]);

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        {/* The whole title is the control. A separate chevron button beside a
            non-clickable heading gives two targets for one action and a small
            one for the action people want. */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className="group flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink"
        >
          <ChevronDownIcon
            className={`w-4 h-4 shrink-0 text-slate transition-transform duration-150 ${open ? "" : "-rotate-90"}`}
            aria-hidden
          />
          <span className="group-hover:text-slate transition-colors">Over time</span>
        </button>
        {/* The dropdowns configure the chart, so they arrive with it. Left up
            while collapsed they would be settings for something not on screen. */}
        {open && (
          <div className="flex items-center gap-2">
            <SelectDropdown value={granularity} onChange={setGranularity} options={GRANULARITIES} size="sm" />
            {showEntity && (
              <SelectDropdown value={entity} onChange={setEntity} options={entityOptions} size="sm" />
            )}
            <CheckboxDropdown value={metrics} onChange={setMetrics} options={TREND_METRICS} size="sm" disableUnchecked={atCap} />
          </div>
        )}
      </div>

      {!open ? null : (
      <div id={panelId} className="relative mt-3 rounded-xl border border-slate/10 bg-paper py-4">
        {!hasData && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <span className="text-xs text-slate">{isLoading ? "Loading…" : "No data"}</span>
          </div>
        )}
        <div className="flex">
          {/* Fixed Y axis — stays put while the plot scrolls. Transparent lines
              give it the same auto domain as the scrolling chart so the ticks
              line up with the gridlines. */}
          <div className="shrink-0 pl-1" style={{ width: 40 }}>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData} margin={{ top: 8, right: 0, bottom: 4, left: 0 }}>
                <YAxis
                  tickFormatter={formatYAxis}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                  tick={{ fontSize: 10, fill: "var(--color-slate)" }}
                />
                <XAxis dataKey="date" tick={false} axisLine={false} height={28} />
                {series.map((s) => (
                  <Line key={s.id} dataKey={s.plotKey} stroke="transparent" dot={false} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Scrollable plot + X axis */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-x-auto [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/20 hover:[&::-webkit-scrollbar-thumb]:bg-slate/30"
          >
            <div style={{ minWidth: chartData.length * MIN_POINT_WIDTH + 16 }}>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartData} margin={{ top: 8, right: 28, bottom: 4, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-slate)" strokeOpacity={0.08} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d) => fmtAxisDate(d, granularity)}
                    tickLine={false}
                    axisLine={{ stroke: "var(--color-slate)", strokeOpacity: 0.15 }}
                    tick={{ fontSize: 10, fill: "var(--color-slate)" }}
                    interval={0}
                    height={28}
                    padding={{ left: 8, right: 8 }}
                  />
                  <YAxis hide />
                  <Tooltip
                    content={<TrendTooltip series={series} grain={granularity} />}
                    cursor={{ stroke: "var(--color-slate)", strokeOpacity: 0.2 }}
                  />
                  {series.map((s) => (
                    <Line
                      key={s.id}
                      type="monotone"
                      dataKey={s.plotKey}
                      stroke={s.color}
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 3 }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {series.length > 1 && <TrendLegend series={series} atCap={atCap} />}
      </div>
      )}
    </div>
  );
}
