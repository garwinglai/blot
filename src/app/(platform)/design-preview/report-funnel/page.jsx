"use client";

import { useState } from "react";
import { FIXTURES } from "./fixtures";
import VariantA from "./VariantA";
import VariantB from "./VariantB";

const OBJECTIVES = { leads: "Leads", sales: "Sales" };

/**
 * /design-preview/report-funnel — compares redesigns of the Report page's
 * funnel section. Each variant carries all four supporting views (counts,
 * result trend over time, ad-set breakdown, per-stage trend sparklines) and
 * adapts to the objective. Card width mimics the real Report left column.
 */
export default function ReportFunnelPreview() {
  const [obj, setObj] = useState("leads");
  const data = FIXTURES[obj];

  return (
    <div className="bg-paper min-h-full">
      <div className="sticky top-0 z-40 border-b border-slate/15 bg-paper/95 backdrop-blur">
        <div className="max-w-5xl mx-auto px-6 py-2.5 flex items-center gap-4">
          <span className="text-[11px] uppercase tracking-wide text-slate font-medium">/design-preview/report-funnel</span>
          <label className="flex items-center gap-1.5 text-[12px] ml-auto">
            <span className="text-slate">Objective</span>
            <select
              value={obj}
              onChange={(e) => setObj(e.target.value)}
              className="bg-paper border border-slate/25 rounded px-2 py-1 text-ink text-[12px] focus:outline-none focus:border-plum/50"
            >
              {Object.entries(OBJECTIVES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
        <Panel title="Variant A — Rates path" note="Rate between steps is the hero; counts secondary; per-stage trend on each transition.">
          <VariantA data={data} />
        </Panel>
        <Panel title="Variant B — Compact dashboard" note="KPI tiles + funnel bars (counts prominent) beside the result trend chart.">
          <VariantB data={data} />
        </Panel>
      </div>
    </div>
  );
}

function Panel({ title, note, children }) {
  return (
    <div>
      <div className="mb-3">
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        <p className="text-[11px] text-slate/55">{note}</p>
      </div>
      <div className="rounded-2xl border border-slate/10 bg-card/40 p-6 max-w-[560px]">{children}</div>
    </div>
  );
}
