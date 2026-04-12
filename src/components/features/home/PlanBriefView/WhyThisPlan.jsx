"use client";

export default function WhyThisPlan({ dashboard, data }) {
  if (!dashboard?.marginPercent) return null;

  const { targetRoas, targetCpaCents, marginPercent, aovCents, cpaDollars, eventName, dailyDollars, weeklyConversions, industry } = dashboard;
  const pd = data || {};
  const metricsSource = pd.metrics_source || null;
  const pastWeight = pd.metrics_past_weight;
  const predictions = pd.predictions;

  return (
    <div>
      <h4 className="text-sm font-medium text-ink mb-3">Why This Plan</h4>
      <div className="space-y-4">
        {/* Data source transparency */}
        <SourceBadge source={metricsSource} pastWeight={pastWeight} industry={industry} />

        {/* Break-even with full formula chain */}
        {targetRoas && (
          <ExplainBlock
            title="Break-even math"
            steps={[
              `Your margin: ${marginPercent}%`,
              `Break-even ROAS = 100 / ${marginPercent} = ${targetRoas.toFixed(1)}x`,
              ...(targetCpaCents && aovCents ? [
                `Product price: $${Math.round(aovCents / 100)}`,
                `Break-even CPA = $${Math.round(aovCents / 100)} x ${marginPercent}% = $${Math.round(targetCpaCents / 100)}`,
              ] : []),
            ]}
            conclusion={`You need $${targetRoas.toFixed(1)} back for every $1 in ad spend to break even.`}
          />
        )}

        {/* Projected funnel with input sources */}
        {predictions && (
          <ExplainBlock
            title="How we projected your results"
            steps={[
              predictions.cpmCents ? `CPM: $${(predictions.cpmCents / 100).toFixed(1)} per 1,000 impressions` : null,
              predictions.ctrPct ? `CTR: ${predictions.ctrPct}% of people click` : null,
              predictions.cvrPct ? `Conversion rate: ${predictions.cvrPct}% of clicks become ${eventName}s` : null,
              predictions.projectedConversions != null ? `Projected ${eventName}s: ${predictions.projectedConversions}` : null,
              predictions.projectedRoas != null ? `Projected ROAS: ${predictions.projectedRoas}x` : null,
            ].filter(Boolean)}
            conclusion={cpaDollars && dailyDollars && weeklyConversions
              ? `At $${dailyDollars}/day and $${cpaDollars} per ${eventName}, that's about ${weeklyConversions} per week.`
              : null}
          />
        )}

        {/* Learning phase */}
        <ExplainBlock
          title="What Meta needs to learn"
          steps={[
            `Meta needs ~50 ${eventName}s in 7 days to exit learning phase`,
            `50 / 7 = ~7 ${eventName}s per day`,
            ...(cpaDollars ? [`At $${cpaDollars} per ${eventName}, that's ~$${cpaDollars * 7}/day minimum`] : []),
          ]}
          conclusion={`Until then, costs are higher and results are inconsistent. Don't change anything during this period.`}
        />
      </div>
    </div>
  );
}

function SourceBadge({ source, pastWeight, industry }) {
  if (!source) return null;

  let label;
  if (source === "past_campaigns") {
    label = "Based on your past campaign data";
  } else if (source === "blend" && pastWeight != null) {
    const pct = Math.round(pastWeight * 100);
    label = `Blended: ${pct}% your data, ${100 - pct}% ${industry || "industry"} averages`;
  } else if (source === "industry_benchmark") {
    label = `Based on ${industry || "industry"} averages`;
  } else {
    return null;
  }

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate/5">
      <div className="w-1.5 h-1.5 rounded-full bg-sky shrink-0" />
      <p className="text-[12px] text-ink/60">{label}</p>
    </div>
  );
}

function ExplainBlock({ title, steps, conclusion }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink mb-1">{title}</p>
      <div className="bg-slate/5 rounded-lg px-3 py-2 space-y-0.5">
        {steps.map((step, i) => (
          <p key={i} className="text-[12px] font-mono text-ink/70">{step}</p>
        ))}
      </div>
      {conclusion && (
        <p className="text-[13px] text-ink/60 mt-1.5 leading-relaxed">{conclusion}</p>
      )}
    </div>
  );
}
