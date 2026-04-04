"use client";

export default function WhyThisPlan({ dashboard }) {
  if (!dashboard?.marginPercent) return null;

  const { targetRoas, targetCpaCents, marginPercent, aovCents, cpaDollars, eventName, dailyDollars, weeklyConversions, industry } = dashboard;

  return (
    <div>
      <h4 className="text-sm font-medium text-ink mb-3">Why This Plan</h4>
      <div className="space-y-4">
        {cpaDollars && (
          <ExplainBlock
            title={`Your cost per ${eventName}`}
            plain={`Based on ${industry || "industry"} averages, each ${eventName} through ads costs about $${cpaDollars}.`}
            math={`Average cost per ${eventName}: $${cpaDollars}`}
            conclusion={dailyDollars && weeklyConversions
              ? `At $${dailyDollars}/day, you can expect about ${weeklyConversions} ${eventName}s per week.`
              : null}
          />
        )}

        {targetRoas && (
          <ExplainBlock
            title="Your break-even point"
            plain={`With a ${marginPercent}% profit margin, you need to earn $${targetRoas.toFixed(1)} back for every $1 you spend on ads to break even.`}
            math={`Break-even ROAS = 100 / ${marginPercent}% = ${targetRoas.toFixed(1)}x`}
            conclusion={targetCpaCents && aovCents
              ? `Break-even CPA = $${Math.round(aovCents / 100)} × ${marginPercent}% = $${Math.round(targetCpaCents / 100)}`
              : null}
          />
        )}

        <ExplainBlock
          title="What Meta needs to learn"
          plain={`Meta needs 50 ${eventName}s in the first 7 days to figure out who your best customers are. Until then, your ads are in "learning phase" and cost more.`}
          math={`50 ${eventName}s / 7 days = ~7 ${eventName}s per day`}
          conclusion={cpaDollars && dailyDollars
            ? `At $${dailyDollars}/day and $${cpaDollars} per ${eventName}, that's about ${weeklyConversions || "—"} per week.`
            : null}
        />
      </div>
    </div>
  );
}

function ExplainBlock({ title, plain, math, conclusion }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink mb-1">{title}</p>
      <p className="text-[13px] text-ink/70 leading-relaxed">{plain}</p>
      <div className="bg-slate/5 rounded-lg px-3 py-2 mt-1.5">
        <p className="text-[13px] font-mono text-ink/80">{math}</p>
      </div>
      {conclusion && (
        <p className="text-[13px] text-ink/60 mt-1.5 leading-relaxed">{conclusion}</p>
      )}
    </div>
  );
}
