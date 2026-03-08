"use client";

import { useState } from "react";

function formatNumber(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function ProjectionRow({ label, value }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-slate/8 last:border-0">
      <span className="text-sm text-slate">{label}</span>
      <span className="text-sm font-medium text-ink">{value}</span>
    </div>
  );
}

export default function BudgetProjection({ benchmarks }) {
  const [dailyBudget, setDailyBudget] = useState("");

  const budgetCents = Math.round((parseFloat(dailyBudget) || 0) * 100);
  const hasInput = budgetCents > 0;

  const dailyClicks = hasInput ? budgetCents / benchmarks.cpc_cents : 0;
  const dailyLeads = hasInput ? budgetCents / benchmarks.cpl_cents : 0;
  const dailyReachLow = hasInput ? Math.round((budgetCents / benchmarks.cpm_high_cents) * 1000) : 0;
  const dailyReachHigh = hasInput ? Math.round((budgetCents / benchmarks.cpm_low_cents) * 1000) : 0;
  const monthlyClicks = dailyClicks * 30;
  const monthlyLeads = dailyLeads * 30;

  return (
    <div className="mt-6">
      <p className="text-sm font-medium text-ink mb-3">Estimate with a daily budget</p>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-sm text-slate">$</span>
        <input
          type="number"
          min="1"
          step="1"
          placeholder="e.g. 20"
          value={dailyBudget}
          onChange={(e) => setDailyBudget(e.target.value)}
          className="w-28 rounded-lg border border-slate/10 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-slate/50 focus:outline-none focus:ring-1 focus:ring-plum/30"
        />
        <span className="text-sm text-slate">/ day</span>
      </div>

      {hasInput && (
        <div className="rounded-xl border border-slate/10 bg-white/40 p-4">
          <p className="text-xs text-slate/70 mb-3">Rough estimates based on industry-average ad costs.</p>
          <ProjectionRow label="Est. daily clicks (industry avg)" value={`~${formatNumber(dailyClicks)}`} />
          <ProjectionRow label="Est. daily leads (industry avg)" value={`~${formatNumber(dailyLeads)}`} />
          <ProjectionRow label="Est. daily reach (industry avg)" value={`${formatNumber(dailyReachLow)} - ${formatNumber(dailyReachHigh)}`} />
          <ProjectionRow label="Est. monthly clicks (industry avg)" value={`~${formatNumber(monthlyClicks)}`} />
          <ProjectionRow label="Est. monthly leads (industry avg)" value={`~${formatNumber(monthlyLeads)}`} />
          <p className="text-xs text-slate/70 mt-3">
            These projections use industry-wide averages and are not a guarantee of performance.
            Your actual results may differ significantly.
          </p>
        </div>
      )}
    </div>
  );
}
