"use client";

import { useState } from "react";
import { useMetaDemographics } from "@/hooks";
import { extractResultsFromInsightRow } from "../../shared";
import BarChart from "./BarChart";

const METRICS = [
  { value: "impressions", label: "Impressions" },
  { value: "clicks", label: "Clicks" },
  { value: "results", label: "Results" },
];

function getRowValue(row, metric) {
  if (metric === "impressions") return row.impressions || 0;
  if (metric === "clicks") return row.clicks || 0;
  return extractResultsFromInsightRow(row);
}

function aggregate(insights, metric, getKey) {
  const map = {};
  insights.forEach((row) => {
    const key = getKey(row) ?? "Unknown";
    map[key] = (map[key] || 0) + getRowValue(row, metric);
  });
  return Object.entries(map)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

export default function DemographicsBreakdown({ campaignId, datePreset }) {
  const [metric, setMetric] = useState("impressions");
  const { insights, isLoading, error } = useMetaDemographics(campaignId, datePreset);

  if (isLoading) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Demographics</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-8 text-center text-sm text-slate">
          Loading…
        </div>
      </section>
    );
  }
  if (error || !insights?.length) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Demographics</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-6 text-center text-sm text-slate">
          {error || "No demographic data for this period."}
        </div>
      </section>
    );
  }

  const byAge = aggregate(insights, metric, (r) => r.age);
  const byGender = aggregate(insights, metric, (r) => r.gender);

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-2">Demographics</h2>
      <div className="flex items-center gap-2 mb-6">
        <span className="text-sm text-slate">By age and gender:</span>
        <select
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
          className="text-sm font-medium text-ink bg-paper border border-slate/20 rounded-lg px-3 py-1.5 cursor-pointer hover:border-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/30"
        >
          {METRICS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="rounded-xl border border-slate/10 bg-white/50 p-5">
          <BarChart title="By age" items={byAge} />
        </div>
        <div className="rounded-xl border border-slate/10 bg-white/50 p-5">
          <BarChart title="By gender" items={byGender} />
        </div>
      </div>
    </section>
  );
}
