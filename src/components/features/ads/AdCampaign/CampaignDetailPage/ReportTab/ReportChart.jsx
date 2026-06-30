"use client";

import { memo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// A chart Blot embedded in its read via a ```chart fence. The spec is a JSON string it
// wrote: { type: "bar"|"line", title?, unit?: "$"|"%", data: [{label, value}] }. This is a
// pure DISPLAY of the numbers Blot put in the fence — we never compute or judge a value.
//
// memo()'d on the `spec` string: while the analysis STREAMS, the markdown body re-renders
// on every token, which would otherwise re-render this chart and hand recharts a fresh
// `data` reference each time — replaying its enter animation over and over (the flicker).
// With memo, a chart whose spec is already complete renders once and stays put. Animation
// is also off below: a data report wants a stable chart, not a grow-in effect.
const PLUM = "#7c5cbf";
// Theme variables (not fixed hex) so axis text adapts to dark mode — they swap in `.dark`.
const AXIS = "var(--color-slate)";
const LABEL = "var(--color-ink)";
const LINE = "rgba(128,128,128,0.18)"; // neutral gridline, legible on cream AND coal

function fmt(v, unit) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return v;
  if (unit === "$") return `$${n.toLocaleString()}`;
  if (unit === "%") return `${n}%`;
  return `${n.toLocaleString()}`;
}

// Single-row tooltip: "label · value" on one line. The default recharts content stacks
// the label over the value and prepends a stray ": " (empty series name) — cramped and
// hard to scan. One row, label muted, value emphasized, reads at a glance.
function ChartTooltip({ active, payload, label, unit }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate/20 bg-paper px-2.5 py-1.5 text-[12px] shadow-sm">
      <span className="text-ink/60">{label}</span>
      <span className="font-semibold text-ink tabular-nums">{fmt(payload[0].value, unit)}</span>
    </div>
  );
}

function ReportChart({ spec }) {
  let parsed;
  try {
    parsed = typeof spec === "string" ? JSON.parse(spec) : spec;
  } catch {
    return null; // a malformed fence must never break the read — skip it silently
  }
  const data = (Array.isArray(parsed?.data) ? parsed.data : [])
    .map((d) => ({ label: String(d?.label ?? ""), value: Number(d?.value) }))
    .filter((d) => d.label && Number.isFinite(d.value));
  if (data.length === 0) return null;

  const unit = parsed.unit === "$" || parsed.unit === "%" ? parsed.unit : null;
  const isLine = parsed.type === "line";

  // Size the category axis to the longest label so short labels stay tight and longer
  // ones don't wrap into three clipped lines; truncate anything genuinely long.
  const longest = data.reduce((m, d) => Math.max(m, d.label.length), 0);
  const yWidth = Math.min(132, Math.max(44, Math.round(longest * 6.8)));
  const truncate = (v) => (String(v).length > 18 ? `${String(v).slice(0, 17)}…` : v);

  // The value label sits to the RIGHT of each bar. The longest bar would otherwise fill
  // the whole track and push its label off the edge. Reserve right margin for the widest
  // value label, and give the X domain headroom so the longest bar stops short of it.
  const maxValue = data.reduce((m, d) => Math.max(m, d.value), 0);
  const widestValueLabel = data.reduce((m, d) => Math.max(m, fmt(d.value, unit).length), 0);
  const barRightMargin = Math.min(72, Math.max(28, Math.round(widestValueLabel * 7) + 10));
  const xDomainMax = maxValue > 0 ? maxValue * 1.08 : 1;
  const tooltip = (
    <Tooltip
      cursor={{ fill: "rgba(124,92,191,0.06)" }}
      // pointerEvents:none so the tooltip box can never sit "under" the cursor and steal
      // the hover — that show/hide loop is the flicker. isAnimationActive off so it does
      // not fade/slide in and out as the cursor crosses bars.
      isAnimationActive={false}
      wrapperStyle={{ pointerEvents: "none" }}
      content={<ChartTooltip unit={unit} />}
    />
  );

  return (
    <figure className="my-4 rounded-lg border border-slate/12 bg-paper px-3 pt-3 pb-1">
      {parsed.title && <figcaption className="text-[12px] font-medium text-ink/80 mb-2 px-1">{parsed.title}</figcaption>}
      <ResponsiveContainer width="100%" height={isLine ? 200 : Math.max(120, data.length * 40)}>
        {isLine ? (
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={LINE} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={{ stroke: LINE }} />
            <YAxis tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => fmt(v, unit)} />
            {tooltip}
            <Line type="monotone" dataKey="value" stroke={PLUM} strokeWidth={2} dot={{ r: 2.5, fill: PLUM }} isAnimationActive={false} />
          </LineChart>
        ) : (
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: barRightMargin, bottom: 0, left: 4 }}>
            <XAxis type="number" hide domain={[0, xDomainMax]} tickFormatter={(v) => fmt(v, unit)} />
            <YAxis type="category" dataKey="label" tick={{ fontSize: 12, fill: LABEL }} tickLine={false} axisLine={false} width={yWidth} interval={0} tickFormatter={truncate} />
            {tooltip}
            <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false} label={{ position: "right", fontSize: 11, fill: AXIS, formatter: (v) => fmt(v, unit) }}>
              {data.map((d, i) => (
                <Cell key={i} fill={i === 0 ? PLUM : "rgba(124,92,191,0.45)"} />
              ))}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </figure>
  );
}

// Same spec string → identical chart, so skip the re-render that streaming would force.
export default memo(ReportChart);
