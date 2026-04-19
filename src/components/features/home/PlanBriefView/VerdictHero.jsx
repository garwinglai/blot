"use client";

const VERDICT_CONFIG = {
  green: {
    bg: "bg-emerald-50/60",
    border: "border-emerald-500/20",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
  },
  amber: {
    bg: "bg-amber-50/60",
    border: "border-amber-500/20",
    dot: "bg-amber-500",
    text: "text-amber-700",
  },
  red: {
    bg: "bg-red-50/60",
    border: "border-red-500/20",
    dot: "bg-red-500",
    text: "text-red-700",
  },
};

function buildVerdictStatement(predictions) {
  if (!predictions) return null;
  const { verdict, projectedRoas, projectedProfitCents, gapPct, alternatives } = predictions;

  if (verdict === "green") {
    const profit = Math.round(projectedProfitCents / 100);
    return `Projected to return $${projectedRoas.toFixed(1)} for every $1 spent ($${profit} profit).`;
  }
  if (verdict === "amber") {
    return `Break-even is tight — projected ${projectedRoas.toFixed(1)}x ROAS, ${Math.abs(gapPct)}% ${gapPct >= 0 ? "above" : "below"} break-even.`;
  }
  // red
  const alt = alternatives?.[0];
  const fix = alt ? ` ${alt.description}` : "";
  return `Not projected to be profitable at current metrics (${projectedRoas.toFixed(1)}x ROAS).${fix}`;
}

function fmt(n) {
  if (n == null) return "--";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

export default function VerdictHero({ predictions, dashboard, onEditBudget, planData }) {
  const verdict = predictions?.verdict;
  const style = VERDICT_CONFIG[verdict] || VERDICT_CONFIG.amber;
  const statement = buildVerdictStatement(predictions);

  const metrics = [];
  if (dashboard?.totalSpendCents) metrics.push({ label: "Spend", value: `$${fmt(Math.round(dashboard.totalSpendCents / 100))}` });
  if (dashboard?.durationDays) metrics.push({ label: "Duration", value: `${dashboard.durationDays} days` });
  if (predictions?.projectedConversions != null) metrics.push({ label: "Conversions", value: fmt(predictions.projectedConversions) });
  if (predictions?.projectedRoas != null) metrics.push({ label: "ROAS", value: `${predictions.projectedRoas.toFixed(1)}x` });
  if (predictions?.breakEvenCpaCents) metrics.push({ label: "Break-even CPA", value: `$${Math.round(predictions.breakEvenCpaCents / 100)}` });
  // Phase 4C: historical-blend expected CPA shown next to break-even so the user
  // sees both the ceiling and the actual projection from their past data.
  if (planData?.expected_cpa_cents) {
    const conf = planData.expected_cpa_confidence;
    const costLabel = planData.learning_summary?.cost_label || "CPA";
    metrics.push({
      label: `Your ${costLabel}${conf ? ` (${conf})` : ""}`,
      value: `$${Math.round(planData.expected_cpa_cents / 100)}`,
    });
  }

  return (
    <div>
      {/* Verdict statement */}
      {statement && (
        <div className={`rounded-lg border ${style.border} ${style.bg} px-4 py-3 mb-4`}>
          <div className="flex items-start gap-2.5">
            <div className={`w-2 h-2 rounded-full ${style.dot} mt-1.5 shrink-0`} />
            <p className={`text-[15px] leading-relaxed font-medium ${style.text}`}>{statement}</p>
          </div>
        </div>
      )}

      {/* Compact metric row */}
      {metrics.length > 0 && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {metrics.map((m) => (
            <div key={m.label}>
              <p className="text-[11px] text-slate uppercase tracking-wide">{m.label}</p>
              <p className="text-lg font-semibold text-ink">{m.value}</p>
            </div>
          ))}
          {onEditBudget && (
            <button type="button" onClick={onEditBudget} className="self-end text-[11px] text-plum hover:text-plum/70 transition-colors pb-0.5">
              Edit budget
            </button>
          )}
        </div>
      )}

      {/* Funnel visualization */}
      <FunnelChart predictions={predictions} dashboard={dashboard} />
    </div>
  );
}

const FUNNEL_STAGES = [
  { key: "spend", label: "Ad Spend", color: "bg-plum/15" },
  { key: "impressions", label: "Impressions", color: "bg-slate/8" },
  { key: "clicks", label: "Clicks", color: "bg-slate/8" },
  { key: "conversions", label: "Conversions", color: "bg-slate/8" },
  { key: "revenue", label: "Revenue", color: "bg-emerald/15" },
];

function FunnelChart({ predictions, dashboard }) {
  if (!predictions) return null;

  const stages = [];
  const totalSpend = predictions.totalSpendCents || dashboard?.totalSpendCents;
  if (totalSpend) stages.push({ ...FUNNEL_STAGES[0], value: `$${fmt(Math.round(totalSpend / 100))}`, raw: totalSpend });
  if (predictions.projectedImpressions) stages.push({ ...FUNNEL_STAGES[1], value: fmt(predictions.projectedImpressions), raw: predictions.projectedImpressions });
  if (predictions.projectedClicks) stages.push({ ...FUNNEL_STAGES[2], value: fmt(predictions.projectedClicks), raw: predictions.projectedClicks });
  if (predictions.projectedConversions != null) stages.push({ ...FUNNEL_STAGES[3], value: fmt(predictions.projectedConversions), raw: predictions.projectedConversions });
  if (predictions.projectedRevenueCents) stages.push({ ...FUNNEL_STAGES[4], value: `$${fmt(Math.round(predictions.projectedRevenueCents / 100))}`, raw: predictions.projectedRevenueCents });

  if (stages.length < 3) return null;

  const maxRaw = Math.max(...stages.map((s) => s.raw || 0));

  return (
    <div className="mt-5">
      <p className="text-[11px] text-slate uppercase tracking-wide mb-2">Projected funnel</p>
      <div className="space-y-1">
        {stages.map((stage) => {
          const widthPct = maxRaw > 0 ? Math.max((stage.raw / maxRaw) * 100, 14) : 100;
          return (
            <div key={stage.key} className="flex items-center gap-2">
              <span className="text-[11px] text-slate w-20 shrink-0 text-right">{stage.label}</span>
              <div className="flex-1 min-w-0">
                <div className={`${stage.color} rounded px-2.5 py-1 transition-all`} style={{ width: `${widthPct}%` }}>
                  <span className="text-[13px] font-semibold text-ink whitespace-nowrap">{stage.value}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-slate/50 mt-2">
        Projections based on {dashboard?.industry || "industry"} benchmarks. Actual results will vary.
      </p>
    </div>
  );
}
