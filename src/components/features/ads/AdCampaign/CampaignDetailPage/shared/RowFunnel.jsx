"use client";

import { formatNumber } from "./utils";

const STAGE_STYLES = [
  "bg-plum/15 border-l-plum/40",
  "bg-grape/15 border-l-grape/40",
  "bg-grape/15 border-l-grape/40",
  "bg-apricot/15 border-l-apricot/40",
];

const FUNNEL_WIDTHS = ["w-full", "w-[75%]", "w-[50%]", "w-[25%]"];

export default function RowFunnel({ insights }) {
  if (!insights) return <span className="text-slate/60 text-xs">—</span>;

  const stages = [
    { label: "Impressions", value: insights.impressions || 0 },
    { label: "Reach", value: insights.reach || 0 },
    { label: "Clicks", value: insights.clicks || 0 },
    { label: "Results", value: insights.conversions || 0 },
  ];

  return (
    <div
      className="w-full flex flex-col gap-0.5 py-1"
      title="Impressions → Reach → Clicks → Results"
    >
      {stages.map((stage, i) => (
        <div
          key={stage.label}
          className="flex items-center justify-between gap-2 min-h-[28px] w-full"
        >
          <div className="flex justify-start shrink-0 w-28">
            <div
              className={`rounded-sm border-l-2 py-1.5 min-h-[28px] ${FUNNEL_WIDTHS[i]} ${STAGE_STYLES[i]} transition-all min-w-[0.25rem]`}
            />
          </div>
          <div className="flex items-center justify-end gap-2 min-w-0 shrink-0">
            <span className="text-[10px] text-slate/70 uppercase tracking-wide truncate">{stage.label}</span>
            <span className="text-xs font-medium text-ink tabular-nums">{formatNumber(stage.value)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
