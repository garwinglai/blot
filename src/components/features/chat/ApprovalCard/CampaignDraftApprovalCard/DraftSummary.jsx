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

export default function DraftSummary({ summary, reason, warningsExpanded, onToggleWarnings }) {
  if (!summary || typeof summary !== "object") {
    return <p className="px-5 py-4 text-slate text-sm">Confirm campaign draft</p>;
  }

  const goal = GOAL_LABELS[summary.objective] || summary.objective;
  const tierLabel = summary.budget_tier ? TIER_LABELS[summary.budget_tier] || summary.budget_tier : null;
  const adSets = summary.ad_sets || [];
  const tipItems = [
    ...(summary.strategy_suggestions || []),
    ...(summary.warnings || []),
  ];
  const hasTip = tipItems.length > 0;
  const rawReason = typeof reason === "string" ? reason : "";
  const skipReasons = ["User approved campaign draft", "true", "false"];
  const meaningfulReason = rawReason && !skipReasons.some((r) => rawReason.toLowerCase().includes(r.toLowerCase()));
  const hasReason = meaningfulReason || summary.strategy_reasoning;

  return (
    <div className="px-5 py-5 space-y-5">
      {/* Header */}
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-ink leading-tight">{summary.campaign_name}</h3>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm text-slate/80">{goal}</span>
          <span className="text-slate/40" aria-hidden>·</span>
          <span className="text-sm text-ink font-medium">{summary.budget_display}</span>
          {tierLabel && (
            <>
              <span className="text-slate/40" aria-hidden>·</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate/15 text-slate/90 font-medium">
                {tierLabel}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Audiences */}
      {adSets.length > 0 && (
        <div className="space-y-0">
          <p className="text-[11px] font-medium text-slate/70 uppercase tracking-wider mb-2">
            {adSets.length} {adSets.length === 1 ? "audience" : "audiences"}
          </p>
          <div className="divide-y divide-slate/10">
            {adSets.map((as, i) => (
              <AudienceRow key={i} name={as.name} budget={as.budget} />
            ))}
          </div>
        </div>
      )}

      {/* Why we chose this structure */}
      {hasReason && (() => {
        const text = [meaningfulReason, summary.strategy_reasoning].filter(Boolean).join(" ");
        const cleaned = text.replace(/^\s*true[\s,.]*/i, "").trim();
        return cleaned ? (
          <p className="text-sm text-slate/80 leading-relaxed">{cleaned}</p>
        ) : null;
      })()}

      {/* Tip / Warnings */}
      {hasTip && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onToggleWarnings}
            className="text-xs text-plum hover:text-plum/80 font-medium transition-colors"
          >
            {warningsExpanded ? "Hide tip" : "Show tip"}
          </button>
          {warningsExpanded && (
            <div className="mt-3 p-4 rounded-lg bg-slate/5 border border-slate/10 space-y-2">
              {tipItems.map((w, i) => (
                <p key={i} className="text-sm text-slate/80 leading-relaxed">{w}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
