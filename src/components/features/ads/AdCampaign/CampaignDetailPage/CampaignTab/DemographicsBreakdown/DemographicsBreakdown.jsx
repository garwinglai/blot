"use client";

import { useState } from "react";
import { useMetaDemographics } from "@/hooks";
import { SelectDropdown } from "@/components/ui";
import { extractResultsFromInsightRow } from "../../shared";
import BarChart from "./BarChart";

const METRICS = [
  { key: "impressions", label: "Impressions" },
  { key: "clicks", label: "Clicks" },
  { key: "results", label: "Results" },
];

function getRowValue(row, metric, objective) {
  if (metric === "impressions") return row.impressions || 0;
  if (metric === "clicks") return row.clicks || 0;
  return extractResultsFromInsightRow(row, objective);
}

function aggregate(insights, metric, objective, getKey, compare) {
  const map = {};
  insights.forEach((row) => {
    const key = getKey(row) ?? "Unknown";
    map[key] = (map[key] || 0) + getRowValue(row, metric, objective);
  });
  return Object.entries(map)
    .map(([label, value]) => ({ label, value }))
    .sort(compare ?? ((a, b) => b.value - a.value));
}

// Oldest bracket first (65+, 55-64, …, 18-24). Sort by the bracket's lower bound
// descending; non-numeric labels like "Unknown" sink to the bottom.
function byAgeBracket(a, b) {
  const lower = (label) => {
    const n = parseInt(label, 10);
    return Number.isNaN(n) ? -1 : n;
  };
  return lower(b.label) - lower(a.label);
}

function Frame({ children, action }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-ink">Demographics</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function DemographicsBreakdown({ campaignId, datePreset, objective }) {
  const [metric, setMetric] = useState("impressions");
  const { insights, isLoading, error } = useMetaDemographics(campaignId, datePreset);

  if (isLoading) {
    return (
      <Frame>
        <div className="rounded-xl border border-slate/10 bg-paper px-5 py-8 text-center text-sm text-slate">
          Loading…
        </div>
      </Frame>
    );
  }
  if (error || !insights?.length) {
    return (
      <Frame>
        <div className="rounded-xl border border-slate/10 bg-paper px-5 py-6 text-center text-sm text-slate">
          {error || "No demographic data for this period."}
        </div>
      </Frame>
    );
  }

  const byAge = aggregate(insights, metric, objective, (r) => r.age, byAgeBracket);
  const byGender = aggregate(insights, metric, objective, (r) => r.gender);

  return (
    <Frame
      action={
        <SelectDropdown value={metric} onChange={setMetric} options={METRICS} size="sm" />
      }
    >
      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-5">
        <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-6 @min-[520px]:gap-8">
          <BarChart title="By age" items={byAge} />
          <BarChart title="By gender" items={byGender} />
        </div>
      </div>
    </Frame>
  );
}
