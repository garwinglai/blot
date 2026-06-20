"use client";

import { formatNumber } from "../../shared";

const BAR_COLORS = ["bg-plum/20", "bg-grape/20", "bg-apricot/20"];

export default function BarChart({ title, items, labelClassName = "w-14", columns = 1 }) {
  if (!items?.length) return null;
  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <div>
      <p className="text-xs font-medium text-slate mb-3">{title}</p>
      <div className={columns === 2 ? "grid grid-cols-2 gap-x-6 gap-y-2.5" : "space-y-2.5"}>
        {items.map((item, idx) => (
          <div key={item.label} className="flex items-center gap-3">
            <span className={`${labelClassName} text-xs text-ink shrink-0 truncate`} title={item.label}>{item.label}</span>
            <div className="flex-1 h-6 rounded-md bg-slate/10 overflow-hidden">
              <div
                className={`h-full rounded-md ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                style={{ width: `${(item.value / max) * 100}%` }}
              />
            </div>
            <span className="text-xs font-medium text-ink tabular-nums w-12 text-right">
              {formatNumber(item.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
