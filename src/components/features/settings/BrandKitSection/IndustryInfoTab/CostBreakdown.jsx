"use client";

import { projectCpaRangeFromFunnel } from "@/lib/ads/business/mathHelpers";

const LOW_SAMPLE_THRESHOLD = 20;

function formatCents(cents) {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatRange(low, high) {
  if (low == null || high == null) return "—";
  if (low === high) return formatCents(low);
  return `${formatCents(low)} – ${formatCents(high)}`;
}

function MetricCard({ label, value, description, subtitle, tone }) {
  const border =
    tone === "good" ? "border-plum/30 bg-plum/5" : tone === "warn" ? "border-apricot/40 bg-apricot/5" : "border-slate/10";
  return (
    <div className={`rounded-xl border p-4 ${border}`}>
      <p className="text-xs text-slate uppercase tracking-wide">{label}</p>
      <p className="text-md font-semibold text-ink mt-1">{value}</p>
      <p className="text-xs text-slate/60 mt-1">{description}</p>
      {subtitle && <p className="text-xs text-slate/60 mt-1">{subtitle}</p>}
    </div>
  );
}

// Verdict compares the worst-case projection (high CPA) and the typical case
// (mid CPA) against break-even. "Safe" means even the expensive end of the
// CPM band stays profitable. "Tight" means typical case is fine but a hot
// auction tips it red. "Above" means the typical case is already underwater.
function Verdict({ projectedCpaRange, breakEvenCpaCents }) {
  if (!projectedCpaRange || !breakEvenCpaCents) return null;
  const { mid, high } = projectedCpaRange;

  let barColor, text;
  if (high <= breakEvenCpaCents) {
    barColor = "bg-plum";
    text =
      "Even at the high end of industry CPMs, projected cost stays below break-even. Strong margin to work with.";
  } else if (mid <= breakEvenCpaCents) {
    barColor = "bg-plum";
    text =
      "Typical case fits inside break-even, but a hot auction (high-end CPM) would push you above. Above-average creative widens the cushion.";
  } else if (mid <= breakEvenCpaCents * 1.1) {
    barColor = "bg-apricot";
    text =
      "Typical case lands right at break-even. You'll need above-average creative or targeting to run profitable ads here.";
  } else {
    barColor = "bg-apricot";
    text =
      "Typical case is above break-even at industry rates. Consider raising AOV (bundles, upsells) or running a leads-first funnel.";
  }
  return (
    <div className="mt-3 flex gap-3 rounded-lg py-1">
      <div className={`w-1 shrink-0 rounded-full ${barColor}`} />
      <p className="text-xs leading-relaxed py-1 text-ink/80">{text}</p>
    </div>
  );
}

export default function CostBreakdown({ benchmarks, aovCents, marginPercent, aovSampleSize }) {
  const hasPersonalized = aovCents > 0 && marginPercent > 0;
  const breakEvenCpaCents = hasPersonalized ? Math.round(aovCents * (marginPercent / 100)) : null;
  const breakEvenRoas = marginPercent > 0 ? Math.round((100 / marginPercent) * 10) / 10 : null;

  // Confidence band: project CPA across the CPM low/high band from benchmarks,
  // not a single midpoint. Same funnel math as intake + plan generation.
  const projectedCpaRange = projectCpaRangeFromFunnel({
    cpmLowCents: benchmarks?.cpm_low_cents,
    cpmHighCents: benchmarks?.cpm_high_cents,
    ctrPct: benchmarks?.ctr_pct,
    cvrPct: benchmarks?.conversion_rate_pct,
  });

  // ROAS range inverts the CPA range — best ROAS comes from the cheap end of
  // CPM, worst from the expensive end.
  const projectedRoasLow =
    aovCents && projectedCpaRange?.high
      ? Math.round((aovCents / projectedCpaRange.high) * 10) / 10
      : null;
  const projectedRoasHigh =
    aovCents && projectedCpaRange?.low
      ? Math.round((aovCents / projectedCpaRange.low) * 10) / 10
      : null;

  // Tone — green only when the worst-case projection still fits inside break-even.
  const projectedTone =
    projectedCpaRange && breakEvenCpaCents
      ? projectedCpaRange.high <= breakEvenCpaCents
        ? "good"
        : projectedCpaRange.mid <= breakEvenCpaCents
          ? null
          : "warn"
      : null;

  // Sample-size hint when AOV is from a thin order history. We don't fabricate
  // a numeric AOV interval (we'd need per-order variance which we don't have),
  // we just flag low confidence so the user knows the break-even line is
  // softer than it looks.
  const lowSample =
    aovSampleSize != null && aovSampleSize > 0 && aovSampleSize < LOW_SAMPLE_THRESHOLD;

  if (!hasPersonalized) {
    return (
      <div>
        <p className="text-xs text-slate mb-3">
          Add your AOV and margin above to see personalized projections.
        </p>
        <h2 className="mb-2 text-sm font-medium text-ink">Industry averages</h2>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            label="CPC"
            value={formatCents(benchmarks?.cpc_cents)}
            description="Cost per click"
            subtitle="What you pay each time someone clicks"
          />
          <MetricCard
            label="CPM"
            value={`${formatCents(benchmarks?.cpm_low_cents)} – ${formatCents(benchmarks?.cpm_high_cents)}`}
            description="Cost per impression"
            subtitle="Cost per 1,000 views"
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="mb-2 text-sm font-medium text-ink">Your projections</h2>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <MetricCard
          label="Projected CPA"
          value={formatRange(projectedCpaRange?.low, projectedCpaRange?.high)}
          description="What you'll likely pay per sale"
          subtitle={
            projectedCpaRange
              ? `Typical ${formatCents(projectedCpaRange.mid)} · range from CPM band`
              : "From industry funnel benchmarks"
          }
          tone={projectedTone}
        />
        <MetricCard
          label="Projected ROAS"
          value={
            projectedRoasLow && projectedRoasHigh
              ? projectedRoasLow === projectedRoasHigh
                ? `${projectedRoasLow}x`
                : `${projectedRoasLow}x – ${projectedRoasHigh}x`
              : "—"
          }
          description="What you'll likely earn per ad dollar"
          subtitle="AOV ÷ projected CPA"
          tone={projectedTone}
        />
      </div>

      <h2 className="mb-2 text-sm font-medium text-ink">Your break-even</h2>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <MetricCard
          label="Break-even CPA"
          value={formatCents(breakEvenCpaCents)}
          description="Most you can pay per sale"
          subtitle={`AOV × ${marginPercent}% margin`}
        />
        <MetricCard
          label="Break-even ROAS"
          value={breakEvenRoas ? `${breakEvenRoas}x` : "—"}
          description="Minimum return to stay profitable"
          subtitle={`100 ÷ ${marginPercent}% margin`}
        />
      </div>

      {lowSample && (
        <p className="mb-3 text-xs text-slate/70">
          Based on {aovSampleSize} order{aovSampleSize === 1 ? "" : "s"}. Break-even will sharpen as more orders come in.
        </p>
      )}

      <Verdict projectedCpaRange={projectedCpaRange} breakEvenCpaCents={breakEvenCpaCents} />

      <h2 className="mt-6 mb-2 text-sm font-medium text-ink">Where these come from</h2>
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          label="CPC"
          value={formatCents(benchmarks?.cpc_cents)}
          description="Cost per click"
          subtitle="What you pay each time someone clicks"
        />
        <MetricCard
          label="CPM"
          value={`${formatCents(benchmarks?.cpm_low_cents)} – ${formatCents(benchmarks?.cpm_high_cents)}`}
          description="Cost per impression"
          subtitle="Cost per 1,000 views"
        />
      </div>
    </div>
  );
}
