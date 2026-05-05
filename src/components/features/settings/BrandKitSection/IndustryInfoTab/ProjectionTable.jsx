"use client";

import { Fragment } from "react";

export default function ProjectionTable({ rows, emptyMessage }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate/15 px-4 py-6 text-center">
        <p className="text-[12px] text-slate">{emptyMessage || "No projections available."}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <div className="grid grid-cols-[1fr_auto] gap-x-5 items-baseline">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-slate text-right pb-2 border-b border-slate/15">
          Projected
        </span>
        {rows.map((row) => (
          <Fragment key={row.label}>
            <span className="text-[12px] text-ink/70 py-1.5 border-b border-slate/8 last:border-b-0">
              {row.label}
            </span>
            <span
              className={`text-[14px] tabular-nums text-right py-1.5 border-b border-slate/8 last:border-b-0 ${
                row.accent ? "text-plum font-medium" : "text-ink font-medium"
              }`}
            >
              {row.value}
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
