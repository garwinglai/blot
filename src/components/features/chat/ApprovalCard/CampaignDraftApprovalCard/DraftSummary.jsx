"use client";

const TIER_LABELS = { tier_0: "Micro", tier_1: "Starter", tier_2: "Growth", tier_3: "Scale" };
const GOAL_LABELS = { Sales: "Sales", Leads: "Leads", Traffic: "Traffic", Engagement: "Engagement", Awareness: "Awareness" };

function AudienceRow({ name, budget }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 min-h-[28px]" role="row">
      <span className="text-sm text-ink/90 truncate flex-1 min-w-0">{name}</span>
      <span className="text-sm text-ink font-medium tabular-nums shrink-0">{budget}</span>
    </div>
  );
}

export default function DraftSummary({ summary }) {
  if (!summary || typeof summary !== "object") {
    return <p className="px-5 py-4 text-slate text-sm">Confirm campaign draft</p>;
  }

  const goal = GOAL_LABELS[summary.objective] || summary.objective;
  const tierLabel = summary.budget_tier ? TIER_LABELS[summary.budget_tier] || summary.budget_tier : null;
  const adSets = summary.ad_sets || [];

  return (
    <div className="px-5 py-5 space-y-5">
      {/* Header */}
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-ink leading-tight">{summary.campaign_name}</h3>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm text-ink font-medium">{summary.budget_display}</span>
          {tierLabel && (
            <>
              <span className="text-slate/40" aria-hidden>·</span>
              <span className="text-[10px] text-slate/70">Details: {tierLabel}</span>
            </>
          )}
        </div>
        {summary.break_even_roas != null && summary.break_even_cpa != null && (
          <p className="text-sm font-medium text-ink mt-1">
            Break-even ROAS: {Number(summary.break_even_roas).toFixed(2)} | Max CPA: ${(Number(summary.break_even_cpa) / 100).toFixed(0)}
          </p>
        )}
      </div>

      {/* Objective */}
      <div className="space-y-1.5">
        <p className="text-[12px] font-medium text-slate/70 uppercase tracking-wider">
          Objective: <span className="normal-case font-normal">{goal}</span>
        </p>
      </div>

      {/* Target audience */}
      {adSets.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-slate/70 uppercase tracking-wider">
            Target audience:
          </p>
          {adSets.length === 1 && /broad/i.test(adSets[0]?.name || "") ? (
            <>
              <p className="text-xs text-slate/70">
                Broad: Meta finds best converters.
              </p>
              <p className="text-sm text-slate/80">
                People most likely to buy. Meta will optimize who sees your ads.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs text-slate/70">
                Separate ad sets for each audience segment.
              </p>
              <div className="divide-y divide-slate/10 pt-1">
                {adSets.map((as, i) => (
                  <AudienceRow key={i} name={as.name} budget={as.budget} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Recommended ads */}
      {summary.recommended_ads?.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-slate/70 uppercase tracking-wider">
            Recommended ad concepts:
          </p>
          <p className="text-sm italic text-slate/80">
            {summary.recommended_ads.length} ad concept{summary.recommended_ads.length !== 1 ? "s" : ""} to test
          </p>
          <ul className="space-y-2">
            {summary.recommended_ads.map((ad, i) => (
              <li key={i} className="text-sm text-slate/80">
                <span className="font-medium text-ink">{ad.concept}</span>
                {ad.reason && (
                  <span className="text-slate/70"> — {ad.reason}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

    </div>
  );
}
