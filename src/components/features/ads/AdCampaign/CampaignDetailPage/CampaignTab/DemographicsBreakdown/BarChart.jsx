"use client";

import { formatNumber } from "../../shared";

const BAR_COLORS = ["bg-plum/50", "bg-grape/50", "bg-apricot/50"];

function fmtShare(share) {
  if (!share) return "0%";
  return share >= 10 ? `${Math.round(share)}%` : `${Math.round(share * 10) / 10}%`;
}

function Row({ item, idx, max, total, labelClassName }) {
  return (
    <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3">
      <span className={`${labelClassName} text-xs text-ink truncate`} title={item.label}>
        {item.label}
      </span>
      <div className="h-1.5 rounded-full bg-slate/10 overflow-hidden">
        <div
          className={`h-full rounded-full ${BAR_COLORS[idx % BAR_COLORS.length]}`}
          style={{ width: `${(item.value / max) * 100}%` }}
        />
      </div>
      <span className="text-xs font-medium text-ink tabular-nums w-12 text-right">
        {formatNumber(item.value)}
      </span>
      <span className="text-[11px] text-slate/60 tabular-nums w-10 text-right">
        ({total ? fmtShare((item.value / total) * 100) : "0%"})
      </span>
    </div>
  );
}

// Single column of bars. For a two-column layout, render two of these inside a
// `grid grid-cols-2` and pass a shared `max`/`total` so both columns stay on the
// same scale (see GeographicBreakdown). Keeping this one-path means the bars
// always fill their column the same way Demographics does.
export default function BarChart({ title, items, labelClassName = "w-14", max: maxProp, total: totalProp }) {
  if (!items?.length) return null;
  const max = maxProp ?? Math.max(...items.map((i) => i.value), 1);
  const total = totalProp ?? items.reduce((sum, i) => sum + (i.value || 0), 0);

  return (
    <div>
      {title && <p className="text-xs font-medium text-slate mb-3">{title}</p>}
      <div className="space-y-2.5">
        {items.map((item, idx) => (
          <Row
            key={item.label}
            item={item}
            idx={idx}
            max={max}
            total={total}
            labelClassName={labelClassName}
          />
        ))}
      </div>
    </div>
  );
}
