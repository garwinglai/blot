"use client";

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function MetricCard({ label, value, description, subtitle }) {
  return (
    <div className={`rounded-xl border p-4 border-slate/10`}>
      <p className="text-xs text-slate uppercase tracking-wide">{label}</p>
      <p className="text-md font-semibold text-ink mt-1">{value}</p>
      <p className="text-xs text-slate/60 mt-1">{description}</p>
      <p className="text-xs text-slate/60 mt-1">{subtitle}</p>
    </div>
  );
}

export default function CostBreakdown({ benchmarks, aovCents, marginPercent }) {
  const hasPersonalized = aovCents > 0 && marginPercent > 0;
  const breakEvenCpaCents = hasPersonalized ? Math.round(aovCents * (marginPercent / 100)) : null;
  const minRoas = hasPersonalized ? Math.round(1 / (marginPercent / 100)) : null;

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        {hasPersonalized ? (
          <MetricCard
            label="CPA"
            value={formatCents(breakEvenCpaCents)}
            description="Cost per acquisition"
            subtitle="Break-even amount to acquire a customer"
          />
        ) : (
          <MetricCard
            label="CPL"
            value={formatCents(benchmarks.cpl_cents)}
            description="Cost per lead"
            subtitle="Break-even amount to acquire a lead"
          />
        )}
        {hasPersonalized ? (
          <MetricCard
            label="ROAS"
            value={`${minRoas}:1`}
            description="Return on ad spend"
            subtitle={`For every $1 spent, you need to make $${minRoas}`}
          />
        ) : (
          <MetricCard
            label="CPA"
            value={formatCents(benchmarks.cpa_cents)}
            description="Cost per acquisition"
            subtitle="What you pay for each sale"
          />
        )}
      </div>
      <h2 className="mb-2">Industry averages</h2>
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          label="CPC"
          value={formatCents(benchmarks.cpc_cents)}
          description="Cost per click"
          subtitle="What you pay each time someone clicks"
        />
        <MetricCard
          label="CPM"
          value={`${formatCents(benchmarks.cpm_low_cents)} - ${formatCents(benchmarks.cpm_high_cents)}`}
          description="Cost per impression"
          subtitle="Cost per 1,000 views"
        />
      </div>
    </div>
  );
}
