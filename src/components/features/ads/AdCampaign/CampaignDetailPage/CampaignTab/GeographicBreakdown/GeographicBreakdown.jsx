"use client";

import { useState } from "react";
import { useMetaRegionBreakdown } from "@/hooks";
import { SelectDropdown } from "@/components/ui";
import { extractResultsFromInsightRow } from "../../shared";
import BarChart from "../DemographicsBreakdown/BarChart";

const METRICS = [
  { key: "impressions", label: "Impressions" },
  { key: "clicks", label: "Clicks" },
  { key: "results", label: "Results" },
];

// Regions are long-tailed — most spend lands in a handful. Show the top ones so
// the section stays glanceable instead of a 40-row list.
const TOP_N = 8;

function getRowValue(row, metric) {
  if (metric === "impressions") return row.impressions || 0;
  if (metric === "clicks") return row.clicks || 0;
  return extractResultsFromInsightRow(row);
}

function aggregate(insights, metric) {
  const map = {};
  insights.forEach((row) => {
    const key = row.region ?? "Unknown";
    map[key] = (map[key] || 0) + getRowValue(row, metric);
  });
  return Object.entries(map)
    .map(([label, value]) => ({ label, value }))
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_N);
}

function Frame({ children, action }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-ink">Geographic</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function GeographicBreakdown({ campaignId, datePreset }) {
  const [metric, setMetric] = useState("impressions");
  const { insights, isLoading, error } = useMetaRegionBreakdown(campaignId, datePreset);

  if (isLoading) {
    return (
      <Frame>
        <div className="rounded-xl border border-slate/10 bg-paper px-5 py-8 text-center text-sm text-slate">
          Loading…
        </div>
      </Frame>
    );
  }

  const byRegion = insights?.length ? aggregate(insights, metric) : [];

  if (error || !byRegion.length) {
    return (
      <Frame>
        <div className="rounded-xl border border-slate/10 bg-paper px-5 py-6 text-center text-sm text-slate">
          {error || "No regional data for this period."}
        </div>
      </Frame>
    );
  }

  return (
    <Frame
      action={
        <SelectDropdown value={metric} onChange={setMetric} options={METRICS} size="sm" />
      }
    >
      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-5">
        <BarChart title={`Top regions by ${metric}`} items={byRegion} labelClassName="w-28" columns={2} />
      </div>
    </Frame>
  );
}
